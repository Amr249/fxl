'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { fill } from '@/lib/i18n';
import { currentCustomer } from '@/modules/auth/session';
import { ORDER_STATUSES, type OrderStatus } from '@/modules/orders/machine';
import { requireStaff } from '@/modules/staff/session';
import { dict } from './i18n';
import { acceptQuote, QUOTE_CURRENCIES, REJECT_REASONS, rejectQuote, requestInfo, respondToRequest, sendQuote, staffMove, submitDraft } from './service';

export type FlowState = { ok?: string; error?: string; missing?: string[] } | null;

const loc = (fd: FormData) => (fd.get('locale') === 'en' ? 'en' : 'ar');
const uuid = z.string().uuid();
const msg = (t: ReturnType<typeof dict>, code: string): string => {
  const e = (t.errors as Record<string, string>)[code] ?? (t.staff as unknown as Record<string, unknown>)[code];
  return typeof e === 'string' ? e : t.errors.generic;
};

async function customer(fd: FormData) {
  const locale = loc(fd);
  const c = await currentCustomer();
  if (!c) redirect(`/${locale}/sign-in`);
  return { c, locale, t: dict(locale) };
}

function refresh(locale: string, orderId: string) {
  revalidatePath(`/${locale}/orders/${orderId}`);
  revalidatePath(`/${locale}/orders`);
  revalidatePath(`/${locale}/dashboard`);
  revalidatePath(`/${locale}/staff/orders`);
  revalidatePath(`/${locale}/staff/orders/${orderId}`);
}

// ------------------------------------------------------------------ customer

export async function submitDraftAction(_: FlowState, fd: FormData): Promise<FlowState> {
  const { c, locale, t } = await customer(fd);
  const id = uuid.safeParse(fd.get('orderId'));
  if (!id.success) return { error: t.errors.notFound };
  const r = await submitDraft(c.id, id.data, fd.get('prohibitedAck') === 'on');
  if (!r.ok) return { error: msg(t, r.code) };
  if (r.value.missing.length) return { error: t.missingFields, missing: r.value.missing.map((k) => (t.missing as Record<string, string>)[k] ?? k) };
  refresh(locale, id.data);
  return { ok: t.submitted };
}

const respondSchema = z.object({ orderId: uuid, message: z.string().trim().min(5).max(4000), files: z.array(uuid).max(20) });

export async function respondAction(_: FlowState, fd: FormData): Promise<FlowState> {
  const { c, locale, t } = await customer(fd);
  const p = respondSchema.safeParse({ orderId: fd.get('orderId'), message: fd.get('message') ?? '', files: fd.getAll('files').map(String) });
  if (!p.success) return { error: t.errors.message };
  const r = await respondToRequest(c.id, p.data.orderId, p.data.message, p.data.files);
  if (!r.ok) return { error: msg(t, r.code) };
  refresh(locale, p.data.orderId);
  return { ok: t.responded };
}

export async function acceptQuoteAction(_: FlowState, fd: FormData): Promise<FlowState> {
  const { c, locale, t } = await customer(fd);
  const qid = z.coerce.number().int().positive().safeParse(fd.get('quoteId'));
  const oid = uuid.safeParse(fd.get('orderId'));
  if (!qid.success || !oid.success) return { error: t.errors.notFound };
  const r = await acceptQuote(c.id, qid.data);
  if (!r.ok) return { error: msg(t, r.code) };
  refresh(locale, oid.data);
  revalidatePath(`/${locale}/invoices`);
  return { ok: fill(t.accepted, { inv: r.value.invoiceNo }) };
}

const rejectSchema = z.object({
  quoteId: z.coerce.number().int().positive(), orderId: uuid,
  reason: z.enum(REJECT_REASONS, { message: 'reason' }),
  details: z.string().trim().max(1000).optional().transform((v) => v || null),
}).superRefine((v, ctx) => { if (v.reason === 'other' && !v.details) ctx.addIssue({ code: 'custom', path: ['details'], message: 'reasonText' }); });

export async function rejectQuoteAction(_: FlowState, fd: FormData): Promise<FlowState> {
  const { c, locale, t } = await customer(fd);
  const p = rejectSchema.safeParse({ quoteId: fd.get('quoteId'), orderId: fd.get('orderId'), reason: fd.get('reason') ?? undefined, details: fd.get('details') ?? undefined });
  if (!p.success) {
    const code = p.error.issues[0].message;
    return { error: code === 'reasonText' ? t.errors.reasonText : t.errors.reason };
  }
  const r = await rejectQuote(c.id, p.data.quoteId, p.data.reason, p.data.details);
  if (!r.ok) return { error: msg(t, r.code) };
  refresh(locale, p.data.orderId);
  return { ok: t.rejected };
}

// ------------------------------------------------------------------ staff

const STAFF_ROLES = ['ops'] as const;

export async function staffMoveAction(_: FlowState, fd: FormData): Promise<FlowState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, [...STAFF_ROLES]);
  const t = dict(locale);
  const p = z.object({
    orderId: uuid, to: z.enum(ORDER_STATUSES),
    note: z.string().trim().max(2000).optional().transform((v) => v || null),
  }).safeParse({ orderId: fd.get('orderId'), to: fd.get('to'), note: fd.get('note') ?? undefined });
  if (!p.success) return { error: t.errors.target };
  const r = await staffMove(st.id, p.data.orderId, p.data.to as OrderStatus, p.data.note);
  if (!r.ok) return { error: msg(t, r.code) };
  refresh(locale, p.data.orderId);
  return { ok: p.data.to === 'completed' ? t.staff.completed : t.staff.moved };
}

export async function requestInfoAction(_: FlowState, fd: FormData): Promise<FlowState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, [...STAFF_ROLES]);
  const t = dict(locale);
  const p = z.object({ orderId: uuid, note: z.string().trim().min(5).max(2000) }).safeParse({ orderId: fd.get('orderId'), note: fd.get('note') ?? '' });
  if (!p.success) return { error: t.errors.note };
  const r = await requestInfo(st.id, p.data.orderId, p.data.note);
  if (!r.ok) return { error: msg(t, r.code) };
  refresh(locale, p.data.orderId);
  return { ok: t.staff.requested };
}

const money = z.coerce.number().finite().min(0).max(100_000_000);
const quoteSchema = z.object({
  orderId: uuid,
  currency: z.enum(QUOTE_CURRENCIES),
  validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().trim().max(3000).optional().transform((v) => v || null),
  lines: z.array(z.object({
    labelAr: z.string().trim().min(2).max(200), labelEn: z.string().trim().min(2).max(200),
    qty: z.coerce.number().finite().positive().max(1_000_000), unitPrice: money,
  })).min(1).max(40),
});

export async function sendQuoteAction(_: FlowState, fd: FormData): Promise<FlowState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, [...STAFF_ROLES]);
  const t = dict(locale);
  let lines: unknown = [];
  try { lines = JSON.parse(String(fd.get('lines') || '[]')); } catch { /* validated below */ }
  const p = quoteSchema.safeParse({ orderId: fd.get('orderId'), currency: fd.get('currency'), validUntil: fd.get('validUntil'), notes: fd.get('notes') ?? undefined, lines });
  if (!p.success) {
    const path = p.error.issues[0].path[0];
    return { error: path === 'lines' ? (p.error.issues[0].path.length > 1 ? t.errors.line : t.errors.lines) : path === 'validUntil' ? t.errors.validUntil : t.errors.generic };
  }
  // valid until the end of the chosen day (Riyadh time, UTC+3)
  const validUntil = new Date(`${p.data.validUntil}T23:59:59+03:00`);
  if (Number.isNaN(validUntil.getTime()) || validUntil.getTime() < Date.now()) return { error: t.errors.validUntil };
  const r = await sendQuote(st.id, p.data.orderId, { currency: p.data.currency, validUntil, notes: p.data.notes, lines: p.data.lines });
  if (!r.ok) return { error: msg(t, r.code) };
  refresh(locale, p.data.orderId);
  return { ok: fill(t.staff.quoteSentOk, { v: r.value.version }) };
}
