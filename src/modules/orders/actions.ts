'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { z } from 'zod';
import { getDict, asLocale, pick } from '@/lib/i18n';
import type { Result } from '@/lib/result';
import { currentCustomer } from '@/modules/auth/session';
import type { ActionResult } from '@/ui/toast';
import { dict as payDict } from '@/modules/services/supplier-payment/i18n';
import { docGroups } from './docs';
import { dict } from './i18n';
import { customsSchema, packingSchema, purchaseSchema, shippingSchema, transportSchema } from './schema';
import { cancelOrder, createCustomsOrder, createPurchaseOrder, createShippingOrder, createTransportOrder, savePackingList } from './service';

export type FormState = { error?: string; ok?: string; fields?: Record<string, string> } | null;
export type ShippingState = FormState;

const localeOf = (fd: FormData) => asLocale(fd.get('locale'));
// the shipping form also asks for the supplier's payment details: their messages come last, so a request's own message wins
const messages = (locale: string): Record<string, string> => ({ ...payDict(locale).errors, ...(getDict(locale).shipping.errors as Record<string, string>), ...dict(locale).errors });

async function customerOr(locale: string) {
  const c = await currentCustomer();
  if (!c) redirect(`/${locale}/sign-in`);
  return c;
}

/** Plain string fields of the form; empty values are dropped so optional fields stay undefined. */
function rawFields(fd: FormData) {
  return Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === 'string' && v !== '' && !k.startsWith('$')));
}
function jsonField(fd: FormData, name: string): unknown {
  try { return JSON.parse(String(fd.get(name) || '[]')); } catch { return []; }
}

function failed(issues: z.core.$ZodIssue[], t: Record<string, string>): FormState {
  const fields: Record<string, string> = {};
  for (const i of issues) fields[i.path.join('.') || 'form'] ??= t[i.message] ?? t.invalid;
  return { error: Object.values(fields)[0] ?? t.invalid, fields };
}
function serviceError(r: Extract<Result<unknown>, { ok: false }>, t: Record<string, string>): FormState {
  const msg = t[r.code] ?? t.invalid;
  return { error: msg, fields: r.field ? { [r.field]: msg } : undefined };
}
function done(locale: string, id: string, submitted: boolean): never {
  revalidatePath(`/${locale}/dashboard`);
  revalidatePath(`/${locale}/orders`);
  redirect(`/${locale}/orders/${id}?sent=${submitted ? 1 : 0}`);
}

export async function createShippingAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = localeOf(fd);
  const customer = await customerOr(locale);
  const t = messages(locale);
  const p = shippingSchema.safeParse({ ...rawFields(fd), containers: jsonField(fd, 'containers') });
  if (!p.success) return failed(p.error.issues, t);
  const r = await createShippingOrder(customer, p.data, docGroups(fd));
  if (!r.ok) return serviceError(r, t);
  done(locale, r.value.id, p.data.intent === 'submit');
}

export async function createCustomsAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = localeOf(fd);
  const customer = await customerOr(locale);
  const t = messages(locale);
  const p = customsSchema.safeParse(rawFields(fd));
  if (!p.success) return failed(p.error.issues, t);
  const r = await createCustomsOrder(customer, p.data, docGroups(fd));
  if (!r.ok) return serviceError(r, t);
  done(locale, r.value.id, p.data.intent === 'submit');
}

export async function createPurchaseAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = localeOf(fd);
  const customer = await customerOr(locale);
  const t = messages(locale);
  const p = purchaseSchema.safeParse({ ...rawFields(fd), items: jsonField(fd, 'items') });
  if (!p.success) return failed(p.error.issues, t);
  const r = await createPurchaseOrder(customer, p.data);
  if (!r.ok) return serviceError(r, t);
  done(locale, r.value.id, p.data.intent === 'submit');
}

export async function createTransportAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = localeOf(fd);
  const customer = await customerOr(locale);
  const t = messages(locale);
  const today = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10); // Riyadh / Khartoum day (UTC+3 / UTC+2)
  const p = transportSchema(today).safeParse(rawFields(fd));
  if (!p.success) return failed(p.error.issues, t);
  const r = await createTransportOrder(customer, p.data);
  if (!r.ok) return serviceError(r, t);
  done(locale, r.value.id, p.data.intent === 'submit');
}

export async function savePackingAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = localeOf(fd);
  const customer = await customerOr(locale);
  const t = messages(locale);
  const raw = rawFields(fd);
  const p = packingSchema.safeParse({ ...raw, cartons: jsonField(fd, 'cartons') });
  if (!p.success) return failed(p.error.issues, t);
  const r = await savePackingList(customer, p.data);
  if (!r.ok) return serviceError(r, t);
  revalidatePath(`/${locale}/orders/${p.data.orderId}`);
  return { ok: dict(locale).packing.saved };
}

export async function cancelOrderAction(fd: FormData): Promise<ActionResult> {
  const locale = localeOf(fd);
  const customer = await customerOr(locale);
  const id = String(fd.get('orderId'));
  // not this customer's order, or past the stage a customer may cancel at
  if (!(await cancelOrder(customer.id, id))) return { error: pick(locale, 'تعذّر تنفيذ هذا الإجراء.', 'Could not complete this action.', '无法完成此操作。') };
  revalidatePath(`/${locale}/orders/${id}`);
}
