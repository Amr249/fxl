'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { fill, asLocale } from '@/lib/i18n';
import { kickOutbox } from '@/modules/notify/sender';
import { requireStaff, type StaffRole } from '@/modules/staff/session';
import { DRAFT_DAYS_AHEAD, draftShippingInvoices, saveShippingDefaults } from './drafts';
import { dict } from './i18n';
import { INVOICE_CURRENCIES, INVOICE_KINDS } from './kinds';
import { approves, invoiceScope } from './access';
import { approveDraft, discardDraft, PAY_METHODS, recordPayment, requestInvoice, reviewTransfer, saveWaybill, sendInvoice, updateDraft, voidInvoice, withdrawApproval } from './service';
import { WAYBILL_FIELDS } from './waybill-fields';
import { bulkIds, eachRow } from '@/modules/staff/bulk';
import type { ActionResult } from '@/ui/toast';

export type FormState = { error?: string; ok?: string; fieldErrors?: Record<string, string> } | null;

const loc = (fd: FormData) => asLocale(fd.get('locale'));
type Roles = Exclude<StaffRole, 'admin'>[]; // management may do everything (requireStaff)
const ROLES = ['finance'] as Roles; // approve, void, payments: the accountant
const TEAM = ['finance', 'ops', 'support'] as Roles; // make an invoice, edit it before approval, send it once approved

const lineSchema = z.object({
  labelAr: z.string().trim().min(1).max(200),
  labelEn: z.string().trim().min(1).max(200),
  qty: z.coerce.number().positive().max(1_000_000),
  unitPrice: z.coerce.number().nonnegative().max(100_000_000),
});
const manualSchema = z.object({
  orderNo: z.string().trim().min(3).max(40),
  currency: z.enum(INVOICE_CURRENCIES),
  kind: z.enum(INVOICE_KINDS).catch('other'),
  dueDays: z.coerce.number().int().min(0).max(120),
  notes: z.string().trim().max(1000).optional(),
});

/** A new invoice: an employee's goes to the accountant, the accountant's and management's are approved as they are made. */
export async function newInvoiceAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, TEAM);
  const t = dict(locale);
  const head = manualSchema.safeParse({ orderNo: fd.get('orderNo'), currency: fd.get('currency'), kind: fd.get('kind') ?? 'other', dueDays: fd.get('dueDays') || 7, notes: (fd.get('notes') as string) || undefined });
  if (!head.success) return { error: t.errors.orderNotFound, fieldErrors: { orderNo: t.errors.orderNotFound } };
  let raw: unknown = [];
  try { raw = JSON.parse(String(fd.get('lines') || '[]')); } catch { /* validated below */ }
  const lines = z.array(lineSchema).min(1).max(50).safeParse(raw);
  if (!lines.success) return { error: Array.isArray(raw) && raw.length ? t.errors.line : t.errors.noLines, fieldErrors: { lines: t.errors.line } };
  const r = await requestInvoice(st, { ...head.data, lines: lines.data, approved: approves(st.role) }, invoiceScope(st));
  if (!r.ok) return { error: t.errors[r.code] ?? t.errors.generic, fieldErrors: r.field ? { [r.field]: t.errors[r.code] ?? '' } : undefined };
  revalidatePath(`/${locale}/staff/invoices`);
  redirect(`/${locale}/staff/invoices/${r.value.id}?new=1`);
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
  revalidatePath(`/${locale}/staff/payments`);
  // from the "record a payment" page: continue on the payment itself
  if (fd.get('go') === 'payment') redirect(`/${locale}/staff/payments/${r.value.id}`);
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
  revalidatePath(`/${locale}/staff/payments/${id.data}`);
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

// ---------------------------------------------------------------- before the customer sees it

const draftSchema = z.object({
  invoiceId: z.string().uuid(),
  currency: z.enum(INVOICE_CURRENCIES),
  kind: z.enum(INVOICE_KINDS),
  notes: z.string().trim().max(1000).optional(),
});

function parseLines(fd: FormData) {
  let raw: unknown = [];
  try { raw = JSON.parse(String(fd.get('lines') || '[]')); } catch { /* validated below */ }
  return { raw, lines: z.array(lineSchema).min(1).max(50).safeParse(raw) };
}

/** Saves changes to an invoice that is still waiting for approval. */
export async function updateDraftAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, TEAM);
  const t = dict(locale);
  const head = draftSchema.safeParse({ invoiceId: fd.get('invoiceId'), currency: fd.get('currency'), kind: fd.get('kind'), notes: (fd.get('notes') as string) || undefined });
  if (!head.success) return { error: t.errors.generic };
  const { raw, lines } = parseLines(fd);
  if (!lines.success) return { error: Array.isArray(raw) && raw.length ? t.errors.line : t.errors.noLines, fieldErrors: { lines: t.errors.line } };
  const r = await updateDraft(st, { ...head.data, notes: head.data.notes ?? null, lines: lines.data }, invoiceScope(st));
  if (!r.ok) return { error: t.errors[r.code] ?? t.errors.generic };
  revalidatePath(`/${locale}/staff/invoices`);
  revalidatePath(`/${locale}/staff/invoices/${head.data.invoiceId}`);
  return { ok: t.fin.draftSaved };
}

/** The accountant approves an invoice: it is ready to be sent. The customer is not told yet. */
export async function approveDraftAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const id = z.string().uuid().safeParse(fd.get('invoiceId'));
  if (!id.success) return { error: t.errors.notFound };
  const r = await approveDraft(st, id.data);
  if (!r.ok) return { error: t.errors[r.code] ?? t.errors.generic };
  revalidatePath(`/${locale}/staff/invoices`);
  revalidatePath(`/${locale}/staff/invoices/${id.data}`);
  return { ok: fill(t.fin.approved, { n: r.value.invoiceNo }) };
}

/** The accountant takes back an approval to correct an invoice that was not sent. */
export async function withdrawApprovalAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const id = z.string().uuid().safeParse(fd.get('invoiceId'));
  if (!id.success) return { error: t.errors.notFound };
  const r = await withdrawApproval(st, id.data);
  if (!r.ok) return { error: t.errors[r.code] ?? t.errors.generic };
  revalidatePath(`/${locale}/staff/invoices`);
  revalidatePath(`/${locale}/staff/invoices/${id.data}`);
  return { ok: t.fin.withdrawn };
}

/** Operations, sales, the accountant or management send an approved invoice to the customer for payment. */
export async function sendInvoiceAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, TEAM);
  const t = dict(locale);
  const id = z.string().uuid().safeParse(fd.get('invoiceId'));
  if (!id.success) return { error: t.errors.notFound };
  const r = await sendInvoice(st, id.data, invoiceScope(st));
  if (!r.ok) return { error: t.errors[r.code] ?? t.errors.generic };
  kickOutbox();
  revalidatePath(`/${locale}/staff/invoices`);
  revalidatePath(`/${locale}/staff/invoices/${id.data}`);
  revalidatePath(`/${locale}/invoices`);
  return { ok: fill(t.fin.sent, { n: r.value.invoiceNo }) };
}

/** Deletes an invoice the customer never saw (an employee: only their own, before approval), then goes back to the list. */
export async function discardDraftAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, TEAM);
  const t = dict(locale);
  const id = z.string().uuid().safeParse(fd.get('invoiceId'));
  if (!id.success) return { error: t.errors.notFound };
  const r = await discardDraft(st, id.data, !approves(st.role));
  if (!r.ok) return { error: t.errors[r.code] ?? t.errors.generic };
  revalidatePath(`/${locale}/staff/invoices`);
  redirect(`/${locale}/staff/invoices?status=draft&discarded=1`);
}

/** The accountant runs the pre-arrival job by hand (the same job runs every morning). */
export async function createDraftsNowAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const r = await draftShippingInvoices(st);
  revalidatePath(`/${locale}/staff/invoices`);
  return { ok: r.created ? fill(t.fin.ranSome, { n: r.created }) : fill(t.fin.ranNone, { n: DRAFT_DAYS_AHEAD }) };
}

const defaultsSchema = z.object({ pricePerCbm: z.coerce.number().min(0).max(1_000_000), currency: z.enum(INVOICE_CURRENCIES) });

/** Default price per CBM and currency used by the pre-arrival drafts. */
export async function saveShippingDefaultsAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const v = defaultsSchema.safeParse({ pricePerCbm: fd.get('pricePerCbm') || 0, currency: fd.get('currency') });
  if (!v.success) return { error: t.errors.price, fieldErrors: { pricePerCbm: t.errors.price } };
  await saveShippingDefaults(st, v.data);
  revalidatePath(`/${locale}/staff/invoices`);
  return { ok: t.fin.defaultsSaved };
}

/**
 * The invoice list's bulk bar and row icons, through the same service calls and role checks as the invoice page:
 * `cmd` approve (the accountant), send (an approved invoice to its customer), discard (an invoice the customer never saw).
 */
export async function invoiceBulkAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const cmd = fd.get('cmd');
  if (cmd !== 'approve' && cmd !== 'send' && cmd !== 'discard') return { error: dict(locale).errors.generic };
  const st = await requireStaff(locale, cmd === 'approve' ? ROLES : TEAM);
  const t = dict(locale);
  const ids = bulkIds(fd);
  if (!ids) return { error: t.errors.notFound };
  let sent = false;
  const res = await eachRow(locale, ids, async (id) => {
    const r = cmd === 'approve' ? await approveDraft(st, id)
      : cmd === 'send' ? await sendInvoice(st, id, invoiceScope(st))
      : await discardDraft(st, id, !approves(st.role));
    if (!r.ok) return t.errors[r.code] ?? t.errors.generic;
    if (cmd === 'send') sent = true;
    revalidatePath(`/${locale}/staff/invoices/${id}`);
    return true;
  }, cmd === 'discard' ? t.fin.discarded : undefined);
  if (sent) { kickOutbox(); revalidatePath(`/${locale}/invoices`); }
  revalidatePath(`/${locale}/staff/invoices`);
  return res;
}

/** The payment list's bulk bar: confirms the ticked transfers (the accountant), like "confirm" on the payment page with the amount as sent. */
export async function paymentBulkConfirmAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const ids = bulkIds(fd);
  if (!ids) return { error: t.errors.generic };
  const res = await eachRow(locale, ids, async (id) => {
    const r = await reviewTransfer(st, { paymentId: id, decision: 'confirm', note: null, amount: null });
    if (!r.ok) return t.errors[r.code] ?? t.errors.generic;
    revalidatePath(`/${locale}/staff/payments/${id}`);
    revalidatePath(`/${locale}/staff/invoices/${r.value.invoiceId}`);
    return true;
  }, t.staff.confirmed);
  revalidatePath(`/${locale}/staff/payments`);
  return res;
}
