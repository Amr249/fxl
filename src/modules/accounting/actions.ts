'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { fill, asLocale } from '@/lib/i18n';
import type { Err } from '@/lib/result';
import { rateOn } from '@/modules/finance/fx';
import { requireStaff, type StaffRole } from '@/modules/staff/session';
import { dict } from './i18n';
import { cancelEntry, closeMonth, createVoucher, deleteAccount, postManualEntry, reopenMonth, saveAccount } from './service';
import { ACCOUNT_TYPES, CASH_COUNTRIES, CUR, isDay } from './shared';
import { accountingRepo } from './repo';
import { bulkIds, eachRow } from '@/modules/staff/bulk';
import type { ActionResult } from '@/ui/toast';

export type FormState = { error?: string; ok?: string; fieldErrors?: Record<string, string>; id?: string } | null;

const loc = (fd: FormData) => asLocale(fd.get('locale'));
const ROLES: StaffRole[] = ['finance']; // the accountant; management always passes
const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
const day = z.string().refine(isDay, 'day');
const money = z.coerce.number({ message: 'amount' }).positive('amount').max(1_000_000_000_000, 'amount');
const rate = z.coerce.number({ message: 'rate' }).positive('rate').max(1_000_000, 'rate');

function fail(t: ReturnType<typeof dict>, r: Err): FormState {
  const msg = fill(t.errors[r.code] ?? t.errors.generic, r.vars ?? {});
  return { error: msg, fieldErrors: r.field ? { [r.field]: msg } : undefined };
}
function invalid(t: ReturnType<typeof dict>, e: z.ZodError): FormState {
  const fieldErrors: Record<string, string> = {};
  for (const i of e.issues) fieldErrors[String(i.path[0])] ??= t.errors[i.message] ?? t.errors.required;
  return { error: Object.values(fieldErrors)[0] ?? t.errors.generic, fieldErrors };
}
const touch = (locale: string, ...pages: string[]) => pages.forEach((p) => revalidatePath(`/${locale}/staff/accounting/${p}`));

/** The rate of a day for a currency (dollars per unit), to prefill forms. Null when none was entered yet. */
export async function lookupRateAction(locale: string, currency: string, forDay: string): Promise<number | null> {
  await requireStaff(locale !== 'ar' ? 'en' : 'ar', ROLES);
  if (!(CUR as readonly string[]).includes(currency) || !isDay(forDay)) return null;
  return rateOn(currency, forDay);
}

const accountSchema = z.object({
  id: z.string().uuid().optional(),
  code: z.string().regex(/^[0-9A-Za-z.-]{1,12}$/, 'code'),
  nameAr: z.string().min(1, 'required').max(120),
  nameEn: z.string().min(1, 'required').max(120),
  type: z.enum(ACCOUNT_TYPES, { message: 'type' }),
  parentId: z.string().uuid().nullable(),
  isCash: z.boolean(),
  currency: z.enum(CUR).nullable(),
  country: z.enum(CASH_COUNTRIES).nullable(),
  active: z.boolean(),
});

export async function saveAccountAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const isCash = fd.get('isCash') === '1';
  const p = accountSchema.safeParse({
    id: str(fd, 'id') || undefined, code: str(fd, 'code'), nameAr: str(fd, 'nameAr'), nameEn: str(fd, 'nameEn'), type: str(fd, 'type'),
    parentId: str(fd, 'parentId') || null, isCash, currency: isCash ? str(fd, 'currency') || null : null, country: isCash ? str(fd, 'country') || null : null,
    active: fd.get('active') === '1',
  });
  if (!p.success) return invalid(t, p.error);
  const r = await saveAccount(st, p.data);
  if (!r.ok) return fail(t, r);
  touch(locale, 'accounts', 'cash');
  return { ok: t.accounts.saved, id: r.value.id };
}

export async function deleteAccountAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const id = z.string().uuid().safeParse(fd.get('id'));
  if (!id.success) return { error: t.errors.notFound };
  const r = await deleteAccount(st, id.data);
  if (!r.ok) return fail(t, r);
  touch(locale, 'accounts', 'cash');
  return { ok: t.accounts.deleted };
}

const lineSchema = z.object({
  accountId: z.string().uuid(),
  side: z.enum(['debit', 'credit']),
  amount: money,
  currency: z.enum(CUR),
  rate,
  customerCode: z.string().trim().max(40).optional(),
  note: z.string().trim().max(300).optional(),
});

export async function postEntryAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const head = z.object({ day, memo: z.string().min(1, 'memo').max(500) }).safeParse({ day: str(fd, 'day'), memo: str(fd, 'memo') });
  if (!head.success) return invalid(t, head.error);
  let raw: unknown = [];
  try { raw = JSON.parse(String(fd.get('lines') || '[]')); } catch { /* validated below */ }
  const lines = z.array(lineSchema).min(2).max(100).safeParse(raw);
  if (!lines.success) return { error: Array.isArray(raw) && raw.length >= 2 ? t.errors.lines : t.errors.fewLines, fieldErrors: { lines: t.errors.lines } };
  const r = await postManualEntry(st, { ...head.data, lines: lines.data.map((l) => ({ ...l, customerCode: l.customerCode || null, note: l.note || null })) });
  if (!r.ok) return fail(t, r);
  touch(locale, 'journal', 'ledger', 'trial-balance', 'statements', 'cash', 'accounts', 'periods');
  return { ok: fill(t.journal.posted, { n: r.value.entryNo }), id: r.value.id };
}

export async function cancelEntryAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const p = z.object({ entryId: z.string().uuid(), day, reason: z.string().min(1, 'reason').max(300) }).safeParse({ entryId: str(fd, 'entryId'), day: str(fd, 'day'), reason: str(fd, 'reason') });
  if (!p.success) return invalid(t, p.error);
  const r = await cancelEntry(st, p.data);
  if (!r.ok) return fail(t, r);
  touch(locale, 'journal', `journal/${p.data.entryId}`, 'ledger', 'trial-balance', 'statements', 'cash', 'accounts', 'vouchers');
  return { ok: fill(t.journal.cancelled, { n: r.value.entryNo }), id: r.value.id };
}

const voucherSchema = z.object({
  kind: z.enum(['receipt', 'payment']),
  cashAccountId: z.string().uuid('cashAccount'),
  counterAccountId: z.string().uuid('account'),
  customerCode: z.string().max(40).optional(),
  day,
  amount: money,
  currency: z.enum(CUR, { message: 'currency' }),
  rate,
  party: z.string().max(200).optional(),
  description: z.string().min(1, 'description').max(500),
});

export async function createVoucherAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const p = voucherSchema.safeParse({
    kind: str(fd, 'kind'), cashAccountId: str(fd, 'cashAccountId'), counterAccountId: str(fd, 'counterAccountId'), customerCode: str(fd, 'customerCode') || undefined,
    day: str(fd, 'day'), amount: str(fd, 'amount') || undefined, currency: str(fd, 'currency'), rate: str(fd, 'rate') || undefined,
    party: str(fd, 'party') || undefined, description: str(fd, 'description'),
  });
  if (!p.success) return invalid(t, p.error);
  const r = await createVoucher(st, { ...p.data, customerCode: p.data.customerCode ?? null, party: p.data.party ?? null });
  if (!r.ok) return fail(t, r);
  touch(locale, 'vouchers', 'journal', 'ledger', 'trial-balance', 'statements', 'cash', 'accounts');
  return { ok: fill(t.vouchers.created, { n: r.value.voucherNo }), id: r.value.id };
}

export async function periodAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const month = str(fd, 'month');
  const reopen = fd.get('op') === 'reopen';
  const r = reopen ? await reopenMonth(st, month) : await closeMonth(st, month);
  if (!r.ok) return fail(t, r);
  touch(locale, 'periods', 'journal');
  return { ok: reopen ? t.periods.reopenedOk : t.periods.closedOk };
}

/**
 * The chart of accounts' status select, bulk bar and delete icon (the accountant): `active` on | off re-saves each account
 * as it is with only that changed (saveAccount keeps its checks: a system account stays active); `cmd=delete` deletes accounts with no movement.
 */
export async function accountBulkAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ROLES);
  const t = dict(locale);
  const ids = bulkIds(fd);
  const del = fd.get('cmd') === 'delete';
  const active = fd.get('active');
  if (!ids || (!del && active !== 'on' && active !== 'off')) return { error: t.errors.notFound };
  const all = del ? [] : await accountingRepo.accounts();
  const msg = (r: Err) => fill(t.errors[r.code] ?? t.errors.generic, r.vars ?? {});
  const res = await eachRow(locale, ids, async (id) => {
    if (del) { const r = await deleteAccount(st, id); return r.ok || msg(r); }
    const a = all.find((x) => x.id === id);
    if (!a) return t.errors.notFound;
    if (a.active === (active === 'on')) return true;
    const r = await saveAccount(st, { id: a.id, code: a.code, nameAr: a.nameAr, nameEn: a.nameEn, type: a.type, parentId: a.parentId, isCash: a.isCash, currency: a.currency, country: a.country, active: active === 'on' });
    return r.ok || msg(r);
  }, del ? t.accounts.deleted : t.accounts.saved);
  touch(locale, 'accounts', 'cash');
  return res;
}
