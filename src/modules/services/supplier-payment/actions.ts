'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { z } from 'zod';
import { currentCustomer } from '@/modules/auth/session';
import { requireStaff } from '@/modules/staff/session';
import { dict } from './i18n';
import { recordSchema, supplierPaymentSchema } from './schema';
import { createSupplierPaymentOrder, recordSupplierPayment } from './service';
import { asLocale } from '@/lib/i18n';

export type SupplierPaymentFormState = { error?: string; ok?: string; fields?: Record<string, string> } | null;

const localeOf = (fd: FormData) => asLocale(fd.get('locale'));
const ids = (fd: FormData, name: string) => fd.getAll(name).map(String).filter((v) => /^[0-9a-f-]{36}$/i.test(v));
/** Riyadh business day (UTC+3). */
const today = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);

function rawFields(fd: FormData) {
  return Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === 'string' && v !== '' && !k.startsWith('$')));
}

function failed(issues: z.core.$ZodIssue[], t: Record<string, string>): SupplierPaymentFormState {
  const fields: Record<string, string> = {};
  for (const i of issues) fields[i.path.join('.') || 'form'] ??= t[i.message] ?? t.invalid;
  return { error: Object.values(fields)[0] ?? t.invalid, fields };
}

export async function createSupplierPaymentAction(_: SupplierPaymentFormState, fd: FormData): Promise<SupplierPaymentFormState> {
  const locale = localeOf(fd);
  const customer = await currentCustomer();
  if (!customer) redirect(`/${locale}/sign-in`);
  const t = dict(locale).errors;
  const invoices = ids(fd, 'invoiceFiles');
  const p = supplierPaymentSchema(today()).safeParse({ ...rawFields(fd), hasInvoice: invoices.length > 0 });
  if (!p.success) return failed(p.error.issues, t);
  const r = await createSupplierPaymentOrder(customer, p.data, invoices, ids(fd, 'files'));
  if (!r.ok) {
    const msg = t[r.code] ?? t.invalid;
    return { error: msg, fields: r.field ? { [r.field]: msg } : undefined };
  }
  revalidatePath(`/${locale}/dashboard`);
  revalidatePath(`/${locale}/orders`);
  redirect(`/${locale}/orders/${r.value.id}?sent=${p.data.intent === 'submit' ? 1 : 0}`);
}

export async function recordSupplierPaymentAction(_: SupplierPaymentFormState, fd: FormData): Promise<SupplierPaymentFormState> {
  const locale = localeOf(fd);
  const st = await requireStaff(locale, ['finance']); // money: the accountant and management, never operations
  const d = dict(locale);
  const t = d.staffErrors;
  const p = recordSchema(today()).safeParse({ ...rawFields(fd), receipts: ids(fd, 'receipts') });
  if (!p.success) return failed(p.error.issues, t);
  const r = await recordSupplierPayment(st.id, p.data);
  if (!r.ok) return { error: t[r.code] ?? t.generic };
  for (const l of ['ar', 'en']) {
    revalidatePath(`/${l}/staff/orders/${p.data.orderId}`);
    revalidatePath(`/${l}/orders/${p.data.orderId}`);
  }
  revalidatePath(`/${locale}/staff/orders`);
  revalidatePath(`/${locale}/orders`);
  return { ok: d.saved };
}
