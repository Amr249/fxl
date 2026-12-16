'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { z } from 'zod';
import { currentCustomer } from '@/modules/auth/session';
import { requireStaff } from '@/modules/staff/session';
import { dict } from './i18n';
import { inspectionSchema, reportSchema } from './schema';
import { addInspectionReport, createInspectionOrder } from './service';
import { asLocale } from '@/lib/i18n';

export type InspectionFormState = { error?: string; ok?: string; fields?: Record<string, string> } | null;

const localeOf = (fd: FormData) => asLocale(fd.get('locale'));
const isId = (v: string) => /^[0-9a-f-]{36}$/i.test(v);
const ids = (fd: FormData, name: string) => fd.getAll(name).map(String).filter(isId);
/** Riyadh business day (UTC+3). */
const today = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);

/** Plain string fields; empty values are dropped so optional fields stay undefined. */
function rawFields(fd: FormData) {
  return Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === 'string' && v !== '' && !k.startsWith('$')));
}

function failed(issues: z.core.$ZodIssue[], t: Record<string, string>): InspectionFormState {
  const fields: Record<string, string> = {};
  for (const i of issues) fields[i.path.join('.') || 'form'] ??= t[i.message] ?? t.invalid;
  return { error: Object.values(fields)[0] ?? t.invalid, fields };
}

export async function createInspectionAction(_: InspectionFormState, fd: FormData): Promise<InspectionFormState> {
  const locale = localeOf(fd);
  const customer = await currentCustomer();
  if (!customer) redirect(`/${locale}/sign-in`);
  const t = dict(locale).errors;
  const p = inspectionSchema(today()).safeParse({ ...rawFields(fd), checks: fd.getAll('checks').map(String) });
  if (!p.success) return failed(p.error.issues, t);
  const r = await createInspectionOrder(customer, p.data, ids(fd, 'files'));
  if (!r.ok) {
    const msg = t[r.code] ?? t.invalid;
    return { error: msg, fields: r.field ? { [r.field]: msg } : undefined };
  }
  revalidatePath(`/${locale}/dashboard`);
  revalidatePath(`/${locale}/orders`);
  redirect(`/${locale}/orders/${r.value.id}?sent=${p.data.intent === 'submit' ? 1 : 0}`);
}

export async function addInspectionReportAction(_: InspectionFormState, fd: FormData): Promise<InspectionFormState> {
  const locale = localeOf(fd);
  const st = await requireStaff(locale, ['ops']);
  const d = dict(locale);
  const t = d.staffErrors;
  const p = reportSchema(today()).safeParse({ ...rawFields(fd), photos: ids(fd, 'photos') });
  if (!p.success) return failed(p.error.issues, t);
  const r = await addInspectionReport(st.id, p.data);
  if (!r.ok) return { error: t[r.code] ?? t.generic };
  for (const l of ['ar', 'en']) {
    revalidatePath(`/${l}/staff/orders/${p.data.orderId}`);
    revalidatePath(`/${l}/orders/${p.data.orderId}`);
  }
  return { ok: d.saved };
}
