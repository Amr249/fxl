'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { fill } from '@/lib/i18n';
import { requireStaff } from '@/modules/staff/session';
import { dict } from './i18n';
import { issueManualInvoice, PAY_METHODS, recordPayment, reviewTransfer, saveWaybill, voidInvoice } from './service';
import { WAYBILL_FIELDS } from './waybill-fields';

export type FormState = { error?: string; ok?: string; fieldErrors?: Record<string, string> } | null;

const loc = (fd: FormData) => (fd.get('locale') === 'en' ? 'en' : 'ar');
const ROLES = ['finance', 'ops'] as ('finance' | 'ops')[];

const lineSchema = z.object({
  labelAr: z.string().trim().min(1).max(200),
  labelEn: z.string().trim().min(1).max(200),
  qty: z.coerce.number().positive().max(1_000_000),
  unitPrice: z.coerce.number().nonnegative().max(100_000_000),
});
const manualSchema = z.object({
  orderNo: z.string().trim().min(3).max(40),
  currency: z.enum(['SAR', 'USD', 'SDG']),
  dueDays: z.coerce.number().int().min(0).max(120),
  notes: z.string().trim().max(1000).optional(),
});

export async function issueManualInvoiceAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const head = manualSchema.safeParse({ orderNo: fd.get('orderNo'), currency: fd.get('currency'), dueDays: fd.get('dueDays') || 7, notes: (fd.get('notes') as string) || undefined });
  if (!head.success) return { error: t.errors.orderNotFound, fieldErrors: { orderNo: t.errors.orderNotFound } };
  let raw: unknown = [];
  try { raw = JSON.parse(String(fd.get('lines') || '[]')); } catch { /* validated below */ }
  const lines = z.array(lineSchema).min(1).max(50).safeParse(raw);
  if (!lines.success) return { error: Array.isArray(raw) && raw.length ? t.errors.line : t.errors.noLines, fieldErrors: { lines: t.errors.line } };
  const r = await issueManualInvoice(st, { ...head.data, lines: lines.data });
  if (!r.ok) return { error: t.errors[r.code] ?? t.errors.generic, fieldErrors: r.field ? { [r.field]: t.errors[r.code] ?? '' } : undefined };
  revalidatePath(`/${locale}/staff/invoices`);
  return { ok: fill(t.staff.issued, { n: r.value.invoiceNo }) };
}

export async function voidInvoiceAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const id = z.string().uuid().safeParse(fd.get('invoiceId'));
  const reason = String(fd.get('reason') ?? '').trim().slice(0, 500);
  if (!id.success) return { error: t.errors.notFound };
  if (!reason) return { error: t.errors.reason, fieldErrors: { reason: t.errors.reason } };
  const r = await voidInvoice(st, id.data, reason);
  if (!r.ok) return { error: t.errors[r.code] ?? t.errors.generic };
  revalidatePath(`/${locale}/staff/invoices`);
  revalidatePath(`/${locale}/staff/invoices/${id.data}`);
  return { ok: t.staff.voidedOk };
}

const paySchema = z.object({
  invoiceId: z.string().uuid(),
  amount: z.coerce.number({ message: 'amount' }).positive('amount'),
  paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date'),
  method: z.enum(PAY_METHODS, { message: 'method' }),
  note: z.string().trim().max(500).optional(),
  receipt: z.string().uuid().optional(),
});

/** Finance records a payment the customer made outside the portal. */
export async function recordPaymentAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const p = paySchema.safeParse({
    invoiceId: fd.get('invoiceId'), amount: fd.get('amount') || undefined, paidAt: fd.get('paidAt'), method: fd.get('method'),
    note: (fd.get('note') as string) || undefined, receipt: (fd.getAll('receipt')[0] as string) || undefined,
  });
  if (!p.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of p.error.issues) fieldErrors[String(i.path[0])] ??= t.errors[i.message] ?? t.errors.generic;
    return { error: Object.values(fieldErrors)[0], fieldErrors };
  }
  const date = new Date(`${p.data.paidAt}T12:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.getTime() > Date.now() + 86_400_000) return { error: t.errors.date, fieldErrors: { paidAt: t.errors.date } };
  const r = await recordPayment(st, { invoiceId: p.data.invoiceId, amount: p.data.amount, paidAt: date, method: p.data.method, note: p.data.note ?? null, receiptFileId: p.data.receipt ?? null });
  if (!r.ok) {
    const msg = fill(t.errors[r.code] ?? t.errors.generic, r.vars ?? {});
    return { error: msg, fieldErrors: r.field ? { [r.field]: msg } : undefined };
  }
  revalidatePath(`/${locale}/staff/invoices`);
  revalidatePath(`/${locale}/staff/invoices/${p.data.invoiceId}`);
  return { ok: t.staff.recorded };
}

export async function reviewTransferAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const id = z.string().uuid().safeParse(fd.get('paymentId'));
  if (!id.success) return { error: t.errors.generic };
  const decision = fd.get('decision') === 'reject' ? 'reject' : 'confirm';
  const note = String(fd.get('note') ?? '').trim().slice(0, 500) || null;
  const amount = Number(fd.get('amount') || 0);
  if (decision === 'reject' && !note) return { error: t.errors.noteRequired, fieldErrors: { note: t.errors.noteRequired } };
  const r = await reviewTransfer(st, { paymentId: id.data, decision, note, amount: Number.isFinite(amount) && amount > 0 ? amount : null });
  if (!r.ok) return { error: t.errors[r.code] ?? t.errors.generic };
  revalidatePath(`/${locale}/staff/payments`);
  revalidatePath(`/${locale}/staff/invoices/${r.value.invoiceId}`);
  return { ok: decision === 'confirm' ? t.staff.confirmed : t.staff.rejected };
}

export async function saveWaybillAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const id = z.string().uuid().safeParse(fd.get('invoiceId'));
  if (!id.success) return { error: t.errors.notFound };
  const values = Object.fromEntries(WAYBILL_FIELDS.map((k) => [k, String(fd.get(k) ?? '')]));
  const r = await saveWaybill(st, id.data, values);
  if (!r.ok) return { error: t.errors[r.code] ?? t.errors.generic };
  revalidatePath(`/${locale}/staff/invoices/${id.data}`);
  revalidatePath(`/${locale}/invoices/${id.data}`);
  return { ok: t.wb.saved };
}
