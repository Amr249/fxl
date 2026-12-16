'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { z } from 'zod';
import { currentCustomer } from '@/modules/auth/session';
import type { FormState } from '@/modules/orders/actions';
import { dict as ordersDict } from '@/modules/orders/i18n';
import { dict } from './i18n';
import { carSchema, equipmentSchema, isSimpleType, sourcingSchema, visitSchema } from './schema';
import { createSimpleOrder } from './service';
import { asLocale } from '@/lib/i18n';

const localeOf = (fd: FormData) => asLocale(fd.get('locale'));
const messages = (locale: string): Record<string, string> => ({ ...ordersDict(locale).errors, ...dict(locale).errors });
/** Riyadh / Khartoum day, so "not in the past" matches the customer's calendar. */
const today = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);

/** Single-value string fields; empty values are dropped so optional fields stay undefined. */
function rawFields(fd: FormData) {
  return Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === 'string' && v !== '' && !k.startsWith('$') && !k.startsWith('_')));
}
const list = (fd: FormData, name: string) => fd.getAll(name).map(String);
const ids = (fd: FormData, name: string) => fd.getAll(name).map(String).filter((v) => /^[0-9a-f-]{36}$/i.test(v));

function failed(issues: z.core.$ZodIssue[], t: Record<string, string>): FormState {
  const fields: Record<string, string> = {};
  for (const i of issues) fields[i.path.join('.') || 'form'] ??= t[i.message] ?? t.invalid;
  return { error: Object.values(fields)[0] ?? t.invalid, fields };
}

/** One action for the four request types; the form sends its type in a hidden field. */
export async function createSimpleAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = localeOf(fd);
  const customer = await currentCustomer();
  if (!customer) redirect(`/${locale}/sign-in`);
  const t = messages(locale);
  const type = String(fd.get('type') ?? '');
  if (!isSimpleType(type)) return { error: t.invalid };
  const raw = rawFields(fd);

  const p =
    type === 'sourcing' ? sourcingSchema(today()).safeParse({ ...raw, links: list(fd, 'links') })
    : type === 'visit' ? visitSchema(today()).safeParse({ ...raw, services: list(fd, 'services') })
    : type === 'car' ? carSchema(new Date().getUTCFullYear()).safeParse(raw)
    : equipmentSchema(today()).safeParse(raw);
  if (!p.success) return failed(p.error.issues, t);

  const r = await createSimpleOrder(customer, type, p.data, ids(fd, 'files'));
  if (!r.ok) {
    const msg = t[r.code] ?? t.invalid;
    return { error: msg, fields: r.field ? { [r.field]: msg } : undefined };
  }
  revalidatePath(`/${locale}/dashboard`);
  revalidatePath(`/${locale}/orders`);
  redirect(`/${locale}/orders/${r.value.id}?sent=${p.data.intent === 'submit' ? 1 : 0}`);
}
