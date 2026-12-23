'use server';

import { openShipmentIfReady } from '@/modules/shipments/auto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { fill, asLocale } from '@/lib/i18n';
import { currentCustomer } from '@/modules/auth/session';
import { ORDER_STATUSES, type OrderStatus } from '@/modules/orders/machine';
import { requireStaff } from '@/modules/staff/session';
import { bulkIds, eachRow } from '@/modules/staff/bulk';
import type { ActionResult } from '@/ui/toast';
import { dict } from './i18n';
import { BEHALF_CHANNELS } from './behalf';
import { quotesRepo } from './repo';
import { acceptQuote, approveQuote, decideCreditSale, ownerScope, QUOTE_CURRENCIES, REJECT_REASONS, rejectApproval, rejectQuote, requestCreditSale, requestInfo, respondToRequest, sendQuote, staffMove, submitDraft } from './service';

export type FlowState = { ok?: string; error?: string; missing?: string[] } | null;

const loc = (fd: FormData) => asLocale(fd.get('locale'));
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
  return { ok: t.accepted };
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

// Review and pricing belong to sales and customer service; operations can still move an order along.
const SALES = ['support'] as const;
const STAFF_ROLES = ['support', 'ops'] as const;

// The customer's own steps, done by an employee on their behalf: same services and rules, recorded under the employee.
/** The order when this employee may work on it (sales: only their own customers). */
async function behalfOrder(st: { id: string; role: string }, id: unknown) {
  const p = uuid.safeParse(id);
  return p.success ? (await quotesRepo.staffDetail(p.data, ownerScope(st)))?.order ?? null : null;
}

export async function staffSubmitDraftAction(_: FlowState, fd: FormData): Promise<FlowState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, [...STAFF_ROLES]);
  const t = dict(locale);
  const o = await behalfOrder(st, fd.get('orderId'));
  if (!o) return { error: t.errors.notFound };
  const r = await submitDraft(o.customerId, o.id, fd.get('prohibitedAck') === 'on', { id: st.id, note: fill(t.behalf.sentBy, { name: st.name }) });
  if (!r.ok) return { error: msg(t, r.code) };
  if (r.value.missing.length) return { error: t.missingFields, missing: r.value.missing.map((k) => (t.missing as Record<string, string>)[k] ?? k) };
  refresh(locale, o.id);
  return { ok: t.submitted };
}

const answerSchema = z.object({
  quoteId: z.coerce.number().int().positive(), answer: z.enum(['accept', 'reject']),
  how: z.enum(BEHALF_CHANNELS, { message: 'how' }),
  note: z.string().trim().max(500).optional().transform((v) => v || null),
  reason: z.enum(REJECT_REASONS, { message: 'reason' }).optional(),
}).superRefine((v, ctx) => {
  if (v.answer === 'reject' && !v.reason) ctx.addIssue({ code: 'custom', path: ['reason'], message: 'reason' });
  if (v.answer === 'reject' && v.reason === 'other' && !v.note) ctx.addIssue({ code: 'custom', path: ['note'], message: 'reasonText' });
});

/** The customer answered the quote outside the portal: how they told us is required. */
export async function staffAnswerQuoteAction(_: FlowState, fd: FormData): Promise<FlowState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, [...SALES]);
  const t = dict(locale);
  const o = await behalfOrder(st, fd.get('orderId'));
  if (!o) return { error: t.errors.notFound };
  const p = answerSchema.safeParse({ quoteId: fd.get('quoteId'), answer: fd.get('answer'), how: fd.get('how') || undefined, note: fd.get('note') ?? undefined, reason: fd.get('reason') || undefined });
  if (!p.success) {
    const code = p.error.issues[0].message;
    return { error: code === 'how' ? t.behalf.howMissing : code === 'reason' ? t.errors.reason : code === 'reasonText' ? t.errors.reasonText : t.errors.generic };
  }
  const v = p.data;
  const line = fill(v.answer === 'accept' ? t.behalf.acceptedBy : t.behalf.rejectedBy, { name: st.name, how: t.behalf.channels[v.how] });
  if (v.answer === 'accept') {
    const r = await acceptQuote(o.customerId, v.quoteId, { id: st.id, how: v.how, note: [line, v.note].filter(Boolean).join(' — ') });
    if (!r.ok) return { error: msg(t, r.code) };
    refresh(locale, o.id);
    revalidatePath(`/${locale}/staff/invoices`);
    return { ok: fill(t.behalf.accepted, { inv: r.value.invoiceNo }) };
  }
  const r = await rejectQuote(o.customerId, v.quoteId, v.reason!, v.note, { id: st.id, how: v.how, note: line });
  if (!r.ok) return { error: msg(t, r.code) };
  refresh(locale, o.id);
  return { ok: t.behalf.rejected };
}

export async function staffMoveAction(_: FlowState, fd: FormData): Promise<FlowState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, [...STAFF_ROLES]);
  const t = dict(locale);
  const p = z.object({
    orderId: uuid, to: z.enum(ORDER_STATUSES),
    note: z.string().trim().max(2000).optional().transform((v) => v || null),
  }).safeParse({ orderId: fd.get('orderId'), to: fd.get('to'), note: fd.get('note') ?? undefined });
  if (!p.success) return { error: t.errors.target };
  const r = await staffMove(st, p.data.orderId, p.data.to as OrderStatus, p.data.note);
  if (!r.ok) return { error: msg(t, r.code) };
  refresh(locale, p.data.orderId);
  if (p.data.to === 'accepted') revalidatePath(`/${locale}/staff/invoices`);
  return { ok: p.data.to === 'completed' ? t.staff.completed : t.staff.moved };
}

export async function requestInfoAction(_: FlowState, fd: FormData): Promise<FlowState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, [...SALES]);
  const t = dict(locale);
  const p = z.object({ orderId: uuid, note: z.string().trim().min(5).max(2000) }).safeParse({ orderId: fd.get('orderId'), note: fd.get('note') ?? '' });
  if (!p.success) return { error: t.errors.note };
  const r = await requestInfo(st, p.data.orderId, p.data.note);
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
  discount: z.preprocess((v) => (v === '' || v == null ? 0 : v), money),
  lines: z.array(z.object({
    labelAr: z.string().trim().min(2).max(200), labelEn: z.string().trim().min(2).max(200),
    qty: z.coerce.number().finite().positive().max(1_000_000), unitPrice: money,
  })).min(1).max(40),
});

export async function sendQuoteAction(_: FlowState, fd: FormData): Promise<FlowState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, [...SALES]);
  const t = dict(locale);
  let lines: unknown = [];
  try { lines = JSON.parse(String(fd.get('lines') || '[]')); } catch { /* validated below */ }
  const p = quoteSchema.safeParse({ orderId: fd.get('orderId'), currency: fd.get('currency'), validUntil: fd.get('validUntil'), notes: fd.get('notes') ?? undefined, discount: fd.get('discount'), lines });
  if (!p.success) {
    const path = p.error.issues[0].path[0];
    return { error: path === 'lines' ? (p.error.issues[0].path.length > 1 ? t.errors.line : t.errors.lines) : path === 'validUntil' ? t.errors.validUntil : path === 'discount' ? t.errors.discount : t.errors.generic };
  }
  // valid until the end of the chosen day (Riyadh time, UTC+3)
  const validUntil = new Date(`${p.data.validUntil}T23:59:59+03:00`);
  if (Number.isNaN(validUntil.getTime()) || validUntil.getTime() < Date.now()) return { error: t.errors.validUntil };
  const r = await sendQuote(st, p.data.orderId, { currency: p.data.currency, validUntil, notes: p.data.notes, discount: p.data.discount, lines: p.data.lines });
  if (!r.ok) return { error: msg(t, r.code) };
  // the customer already agreed outside the portal (WhatsApp, phone…): record their yes now, as if they accepted it
  if (fd.get('agreed') === 'on' && !r.value.pending) {
    const a = await acceptQuote(r.value.customerId, r.value.quoteId, { id: st.id, how: 'whatsapp', note: t.staff.agreedNote });
    refresh(locale, p.data.orderId);
    revalidatePath(`/${locale}/staff/invoices`);
    if (!a.ok) return { error: msg(t, a.code) };
    return { ok: fill(t.staff.agreedOk, { inv: a.value.invoiceNo }) };
  }
  refresh(locale, p.data.orderId);
  revalidatePath(`/${locale}/staff/approvals`);
  return { ok: fill(!r.value.pending ? t.staff.quoteSentOk : r.value.price ? t.staff.pricePendingOk : t.staff.quotePendingOk, { v: r.value.version }) };
}

// ------------------------------------------------------------------ discount approval (management only)

const approvalSchema = z.object({ quoteId: z.coerce.number().int().positive(), note: z.string().trim().max(1000).optional().transform((v) => v || null) });

async function approval(fd: FormData, decide: typeof approveQuote | typeof rejectApproval, okKey: 'approvedOk' | 'rejectedOk'): Promise<FlowState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, []); // no role listed: only admin passes
  const t = dict(locale);
  const p = approvalSchema.safeParse({ quoteId: fd.get('quoteId'), note: fd.get('note') ?? undefined });
  if (!p.success) return { error: t.errors.generic };
  const r = await decide(st, p.data.quoteId, p.data.note);
  if (!r.ok) return { error: msg(t, r.code) };
  refresh(locale, r.value.orderId);
  revalidatePath(`/${locale}/staff/approvals`);
  return { ok: okKey === 'rejectedOk' && 'price' in r.value && r.value.price ? t.approvals.priceRejectedOk : t.approvals[okKey] };
}

export async function approveQuoteAction(_: FlowState, fd: FormData): Promise<FlowState> {
  return approval(fd, approveQuote, 'approvedOk');
}

export async function rejectApprovalAction(_: FlowState, fd: FormData): Promise<FlowState> {
  return approval(fd, rejectApproval, 'rejectedOk');
}

// ------------------------------------------------------------------ credit sale

const creditSchema = z.object({ orderId: uuid, reason: z.string().trim().min(5).max(1000), days: z.coerce.number().int().min(1).max(365) });

export async function requestCreditAction(_: FlowState, fd: FormData): Promise<FlowState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, [...SALES]);
  const t = dict(locale);
  const p = creditSchema.safeParse({ orderId: fd.get('orderId'), reason: fd.get('reason') ?? '', days: fd.get('days') });
  if (!p.success) return { error: p.error.issues[0].path[0] === 'days' ? t.errors.creditDays : t.errors.note };
  const r = await requestCreditSale(st, p.data.orderId, p.data.reason, p.data.days);
  if (!r.ok) return { error: msg(t, r.code) };
  if (r.value.approved) await openShipmentIfReady(p.data.orderId);
  refresh(locale, p.data.orderId);
  revalidatePath(`/${locale}/staff/approvals`);
  revalidatePath(`/${locale}/staff`, 'layout'); // the approvals badge
  return { ok: r.value.approved ? t.credit.approvedOk : t.credit.requestedOk };
}

const creditDecision = z.object({ id: uuid, note: z.string().trim().max(1000).optional().transform((v) => v || null) });

async function creditDecide(fd: FormData, approve: boolean): Promise<FlowState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, []); // no role listed: only admin passes
  const t = dict(locale);
  const p = creditDecision.safeParse({ id: fd.get('id'), note: fd.get('note') ?? undefined });
  if (!p.success) return { error: t.errors.generic };
  const r = await decideCreditSale(st, p.data.id, approve, p.data.note);
  if (!r.ok) return { error: msg(t, r.code) };
  if (approve) await openShipmentIfReady(r.value.orderId);
  refresh(locale, r.value.orderId);
  revalidatePath(`/${locale}/staff/approvals`);
  revalidatePath(`/${locale}/staff`, 'layout');
  return { ok: approve ? t.credit.approvedOk : t.credit.rejectedOk };
}

export async function approveCreditAction(_: FlowState, fd: FormData): Promise<FlowState> {
  return creditDecide(fd, true);
}

export async function rejectCreditAction(_: FlowState, fd: FormData): Promise<FlowState> {
  return creditDecide(fd, false);
}

/** The staff order list's bulk bar: moves every ticked order to `to` through the same checks as the order page (moves the machine refuses are skipped). */
export async function orderBulkMoveAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const st = await requireStaff(locale, [...STAFF_ROLES]);
  const t = dict(locale);
  const ids = bulkIds(fd);
  const to = z.enum(ORDER_STATUSES).safeParse(fd.get('to'));
  if (!ids || !to.success) return { error: t.errors.target };
  const res = await eachRow(locale, ids, async (id) => {
    const r = await staffMove(st, id, to.data as OrderStatus, null);
    if (!r.ok) return msg(t, r.code);
    refresh(locale, id);
    return true;
  }, to.data === 'completed' ? t.staff.completed : t.staff.moved);
  return res;
}

/**
 * The approvals page's bulk bars (management only): `cmd` approve | reject, `what` quote (discount / price change; ids are
 * quote numbers) or credit (credit sale requests). Each row goes through the same function as its own buttons.
 */
export async function approvalBulkAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  await requireStaff(locale, []); // no role listed: only admin passes
  const t = dict(locale);
  const approve = fd.get('cmd') === 'approve';
  const credit = fd.get('what') === 'credit';
  if (fd.get('cmd') !== 'approve' && fd.get('cmd') !== 'reject') return { error: t.errors.generic };
  const raw = [...new Set(fd.getAll('ids').map(String))].slice(0, 200);
  const ids = credit ? bulkIds(fd) : raw.every((v) => /^\d{1,12}$/.test(v)) && raw.length ? raw : null;
  if (!ids) return { error: t.errors.generic };
  return eachRow(locale, ids, async (id) => {
    const one = new FormData();
    one.set('locale', locale);
    one.set(credit ? 'id' : 'quoteId', id);
    const r = credit ? await creditDecide(one, approve) : await approval(one, approve ? approveQuote : rejectApproval, approve ? 'approvedOk' : 'rejectedOk');
    return r && r.error ? r.error : true;
  });
}
