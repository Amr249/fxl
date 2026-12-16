'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { fill, asLocale } from '@/lib/i18n';
import type { Result } from '@/lib/result';
import { requireStaff } from '@/modules/staff/session';
import { bulkIds, eachRow } from '@/modules/staff/bulk';
import type { ActionResult } from '@/ui/toast';
import { dict, type ModDict } from './i18n';
import { markProfitReviewed, undoProfitReview } from './review';
import { COST_TYPES, KINDS, MONEY_CURRENCIES } from './rules';
import {
  acceptMismatch, addCost, cancelEntry, createEntry, createTransfer, decideExpense, deleteEntry, deleteTransfer,
  receiveTransfer, saveCategory, setCategoryActive, setRate, updateEntry,
} from './service';

export type FormState = { error?: string; ok?: string; fieldErrors?: Record<string, string> } | null;

const ROLES = ['finance'] as ['finance'];
const loc = (fd: FormData) => asLocale(fd.get('locale'));
const str = (fd: FormData, k: string) => { const v = fd.get(k); return typeof v === 'string' && v.trim() ? v.trim() : undefined; };
const base = (locale: string) => `/${locale}/staff/finance`;

const day = z.string({ message: 'day' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'day');
const amount = z.coerce.number({ message: 'amount' }).positive('amount').max(1_000_000_000_000, 'amount');
const currency = z.enum(MONEY_CURRENCIES, { message: 'currency' });
const rate = z.coerce.number({ message: 'rate' }).positive('rate').max(1_000_000, 'rate').optional();
const uuid = (code: string) => z.string({ message: code }).uuid(code);
const money = { day, amount, currency, rate };
const moneyOf = (fd: FormData, dayField = 'day') => ({ day: str(fd, dayField), amount: str(fd, 'amount'), currency: str(fd, 'currency'), rate: str(fd, 'rate') });
const receiptOf = (fd: FormData) => { const v = fd.getAll('receipt')[0]; return typeof v === 'string' && z.string().uuid().safeParse(v).success ? v : null; };

function invalid(t: ModDict, e: z.ZodError): FormState {
  const fieldErrors: Record<string, string> = {};
  for (const i of e.issues) fieldErrors[String(i.path[0])] ??= t.errors[i.message] ?? t.errors.generic;
  return { error: Object.values(fieldErrors)[0] ?? t.errors.generic, fieldErrors };
}
function failed(t: ModDict, r: Extract<Result<unknown>, { ok: false }>): FormState {
  const msg = fill(t.errors[r.code] ?? t.errors.generic, r.vars ?? {});
  return { error: msg, fieldErrors: r.field ? { [r.field]: msg } : undefined };
}

// ------------------------------------------------------------------ exchange rates

const rateSchema = z.object({ day, currency, rate: z.coerce.number({ message: 'rate' }).positive('rate').max(1_000_000, 'rate') });

export async function setRateAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const p = rateSchema.safeParse({ day: str(fd, 'day'), currency: str(fd, 'currency'), rate: str(fd, 'rate') });
  if (!p.success) return invalid(t, p.error);
  const r = await setRate(st, p.data);
  if (!r.ok) return failed(t, r);
  revalidatePath(`${base(locale)}/rates`);
  return { ok: t.rates.saved };
}

// ------------------------------------------------------------------ revenues and expenses

const entrySchema = z.object({
  ...money,
  kind: z.enum(KINDS, { message: 'kind' }),
  categoryId: z.coerce.number({ message: 'category' }).int('category').positive('category').optional(),
  cashAccountId: uuid('account').optional(),
  party: z.string().max(200).optional(),
  description: z.string({ message: 'description' }).min(1, 'description').max(1000, 'description'),
});

/** Record a revenue or an expense, or save changes to one that is not approved (hidden `id`). */
export async function saveEntryAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const p = entrySchema.safeParse({ ...moneyOf(fd), kind: str(fd, 'kind'), categoryId: str(fd, 'categoryId'), cashAccountId: str(fd, 'cashAccountId'), party: str(fd, 'party'), description: str(fd, 'description') });
  if (!p.success) return invalid(t, p.error);
  const v = { ...p.data, categoryId: p.data.categoryId ?? null, cashAccountId: p.data.cashAccountId ?? null, party: p.data.party ?? null, receiptFileId: receiptOf(fd) };
  const id = str(fd, 'id');
  if (id) {
    if (!z.string().uuid().safeParse(id).success) return { error: t.errors.notFound };
    const r = await updateEntry(st, id, v);
    if (!r.ok) return failed(t, r);
    revalidatePath(`${base(locale)}/entries`);
    revalidatePath(`${base(locale)}/entries/${id}`);
    revalidatePath(`/${locale}/staff/approvals`);
    return { ok: r.value.pending && v.kind === 'expense' ? t.entries.resubmitted : t.entries.updated };
  }
  const r = await createEntry(st, v);
  if (!r.ok) return failed(t, r);
  revalidatePath(`${base(locale)}/entries`);
  revalidatePath(`/${locale}/staff/approvals`);
  return { ok: fill(r.value.pending ? t.entries.createdPending : t.entries.created, { n: r.value.entryNo }) };
}

export async function deleteEntryAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const id = z.string().uuid().safeParse(fd.get('id'));
  if (!id.success) return { error: t.errors.notFound };
  const r = await deleteEntry(st, id.data);
  if (!r.ok) return failed(t, r);
  revalidatePath(`${base(locale)}/entries`);
  revalidatePath(`/${locale}/staff/approvals`);
  redirect(`${base(locale)}/entries`);
}

export async function cancelEntryAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const id = z.string().uuid().safeParse(fd.get('id'));
  if (!id.success) return { error: t.errors.notFound };
  const r = await cancelEntry(st, id.data, (str(fd, 'note') ?? '').slice(0, 1000));
  if (!r.ok) return failed(t, r);
  revalidatePath(`${base(locale)}/entries`);
  revalidatePath(`${base(locale)}/entries/${id.data}`);
  return { ok: t.entries.cancelled };
}

/** Management: approve or refuse a pending expense (`decision` = approve | reject). */
export async function decideExpenseAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, []); // admin only
  const t = dict(locale);
  const id = z.string().uuid().safeParse(fd.get('id'));
  if (!id.success) return { error: t.errors.notFound };
  const approve = fd.get('decision') === 'approve';
  const r = await decideExpense(st, id.data, approve, (str(fd, 'note') ?? '').slice(0, 1000) || null);
  if (!r.ok) return failed(t, r);
  revalidatePath(`/${locale}/staff/approvals`);
  revalidatePath(`${base(locale)}/entries`);
  revalidatePath(`${base(locale)}/entries/${id.data}`);
  return { ok: approve ? t.approvals.approved : t.approvals.rejected };
}

// ------------------------------------------------------------------ categories

const categorySchema = z.object({
  id: z.coerce.number().int().positive().optional(),
  kind: z.enum(KINDS, { message: 'kind' }),
  nameAr: z.string({ message: 'name' }).min(1, 'name').max(120, 'name'),
  nameEn: z.string({ message: 'name' }).min(1, 'name').max(120, 'name'),
  accountId: uuid('linkAccount').optional(),
});

export async function saveCategoryAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const p = categorySchema.safeParse({ id: str(fd, 'id'), kind: str(fd, 'kind'), nameAr: str(fd, 'nameAr'), nameEn: str(fd, 'nameEn'), accountId: str(fd, 'accountId') });
  if (!p.success) return invalid(t, p.error);
  const r = await saveCategory(st, { ...p.data, accountId: p.data.accountId ?? null });
  if (!r.ok) return failed(t, r);
  revalidatePath(`${base(locale)}/categories`);
  return { ok: t.categories.saved };
}

export async function toggleCategoryAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const id = z.coerce.number().int().positive().safeParse(fd.get('id'));
  if (!id.success) return { error: t.errors.notFound };
  const r = await setCategoryActive(st, id.data, fd.get('active') === '1');
  if (!r.ok) return failed(t, r);
  revalidatePath(`${base(locale)}/categories`);
  return { ok: t.categories.saved };
}

// ------------------------------------------------------------------ operation costs

const costSchema = z.object({
  ...money,
  target: z.enum(['container', 'order'], { message: 'generic' }),
  containerId: uuid('container').optional(),
  orderNo: z.string().max(40).optional(),
  costType: z.enum(COST_TYPES, { message: 'costType' }),
  cashAccountId: uuid('account').optional(),
  party: z.string().max(200).optional(),
  description: z.string({ message: 'description' }).min(1, 'description').max(1000, 'description'),
});

export async function addCostAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const p = costSchema.safeParse({
    ...moneyOf(fd), target: str(fd, 'target'), containerId: str(fd, 'containerId'), orderNo: str(fd, 'orderNo')?.toUpperCase(), costType: str(fd, 'costType'),
    cashAccountId: str(fd, 'cashAccountId'), party: str(fd, 'party'), description: str(fd, 'description'),
  });
  if (!p.success) return invalid(t, p.error);
  const r = await addCost(st, { ...p.data, cashAccountId: p.data.cashAccountId ?? null, party: p.data.party ?? null, receiptFileId: receiptOf(fd) });
  if (!r.ok) return failed(t, r);
  revalidatePath(`${base(locale)}/costs`);
  revalidatePath(`${base(locale)}/entries`);
  revalidatePath(`/${locale}/staff/approvals`);
  return { ok: fill(r.value.pending ? t.entries.createdPending : t.entries.created, { n: r.value.entryNo }) };
}

// ------------------------------------------------------------------ transfers

const transferSchema = z.object({
  fromAccountId: uuid('account'), toAccountId: uuid('account'),
  sentOn: day, amount, currency, rate,
  reference: z.string().max(120).optional(), note: z.string().max(1000).optional(),
});

export async function createTransferAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const m = moneyOf(fd, 'sentOn');
  const p = transferSchema.safeParse({ fromAccountId: str(fd, 'fromAccountId'), toAccountId: str(fd, 'toAccountId'), sentOn: m.day, amount: m.amount, currency: m.currency, rate: m.rate, reference: str(fd, 'reference'), note: str(fd, 'note') });
  if (!p.success) return invalid(t, p.error);
  const r = await createTransfer(st, { ...p.data, reference: p.data.reference ?? null, note: p.data.note ?? null, receiptFileId: receiptOf(fd) });
  if (!r.ok) return failed(t, r);
  revalidatePath(`${base(locale)}/transfers`);
  return { ok: fill(t.transfers.created, { n: r.value.transferNo }) };
}

const receiveSchema = z.object({ id: uuid('notFound'), receivedOn: day, amount, currency, rate });

export async function receiveTransferAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const m = moneyOf(fd, 'receivedOn');
  const p = receiveSchema.safeParse({ id: str(fd, 'id'), receivedOn: m.day, amount: m.amount, currency: m.currency, rate: m.rate });
  if (!p.success) return invalid(t, p.error);
  const r = await receiveTransfer(st, p.data.id, p.data);
  if (!r.ok) return failed(t, r);
  revalidatePath(`${base(locale)}/transfers`);
  return { ok: r.value.matched ? t.transfers.matchedOk : fill(t.transfers.mismatchOk, { n: r.value.differenceUsd.toFixed(2) }) };
}

export async function acceptMismatchAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const id = z.string().uuid().safeParse(fd.get('id'));
  if (!id.success) return { error: t.errors.notFound };
  const r = await acceptMismatch(st, id.data, (str(fd, 'note') ?? '').slice(0, 1000));
  if (!r.ok) return failed(t, r);
  revalidatePath(`${base(locale)}/transfers`);
  return { ok: t.transfers.accepted };
}

export async function deleteTransferAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const id = z.string().uuid().safeParse(fd.get('id'));
  if (!id.success) return { error: t.errors.notFound };
  const r = await deleteTransfer(st, id.data);
  if (!r.ok) return failed(t, r);
  revalidatePath(`${base(locale)}/transfers`);
  return { ok: t.transfers.deleted };
}

// ------------------------------------------------------------------ review of an operation's profit

const revalidateProfit = (locale: string, orderId: string) => { revalidatePath(`${base(locale)}/profit`); revalidatePath(`${base(locale)}/profit/${orderId}`); };

/** The accountant marks the profit of an order as reviewed (optional note). */
export async function reviewProfitAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const id = z.string().uuid().safeParse(fd.get('orderId'));
  if (!id.success) return { error: t.errors.notFound };
  const r = await markProfitReviewed(st, id.data, (str(fd, 'note') ?? '').slice(0, 1000) || null);
  if (!r.ok) return failed(t, r);
  revalidateProfit(locale, id.data);
  return { ok: t.profit.reviewSaved };
}

export async function undoProfitReviewAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const id = z.string().uuid().safeParse(fd.get('orderId'));
  if (!id.success) return { error: t.errors.notFound };
  const r = await undoProfitReview(st, id.data);
  if (!r.ok) return failed(t, r);
  revalidateProfit(locale, id.data);
  return { ok: t.profit.reviewUndone };
}

// ------------------------------------------------------------------ list bulk bars and row icons (same service calls and roles as above)

const msgOf = (t: ModDict, r: Extract<Result<unknown>, { ok: false }>) => fill(t.errors[r.code] ?? t.errors.generic, r.vars ?? {});

/** Entries list: `cmd` delete (the accountant; approved entries are locked) or approve | reject a pending expense (management only). */
export async function entryBulkAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const cmd = fd.get('cmd');
  if (cmd !== 'delete' && cmd !== 'approve' && cmd !== 'reject') return { error: dict(locale).errors.generic };
  const st = await requireStaff(locale, cmd === 'delete' ? ROLES : []);
  const t = dict(locale);
  const ids = bulkIds(fd);
  if (!ids) return { error: t.errors.notFound };
  const res = await eachRow(locale, ids, async (id) => {
    const r = cmd === 'delete' ? await deleteEntry(st, id) : await decideExpense(st, id, cmd === 'approve', null);
    if (!r.ok) return msgOf(t, r);
    revalidatePath(`${base(locale)}/entries/${id}`);
    return true;
  }, cmd === 'approve' ? t.approvals.approved : cmd === 'reject' ? t.approvals.rejected : undefined);
  revalidatePath(`${base(locale)}/entries`);
  revalidatePath(`/${locale}/staff/approvals`);
  return res;
}

