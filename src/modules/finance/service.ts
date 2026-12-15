import 'server-only';
import { cache } from 'react';
import { ringStaff } from '@/modules/notify/staff-bell';
import { sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { randomDigits } from '@/lib/crypto';
import { err, ok, type Result } from '@/lib/result';
import { isClosed } from '@/modules/accounting/periods';
import { audit, notifyStaff } from '@/modules/notify';
import { BASE, CURRENCIES, isCurrency, isDay, ksaDay, round2, toUsd } from './fx';
import { splitByLoad } from './profit';
import { financeRepo, type EntryFilter, type Tx } from './repo';
import { COST_TYPES, ENTRY_STATUSES, KINDS, TRANSFER_STATUSES, type CostType, type Kind } from './rules';

type Db = Awaited<ReturnType<typeof getDb>>;
export type StaffRef = { id: string; role: string };

export { COST_TYPES, ENTRY_STATUSES, KINDS, TRANSFER_STATUSES, type CostType, type Kind };
/** Currencies that need a rate (the dollar is always 1). */
export const RATE_CURRENCIES = CURRENCIES.filter((c) => c !== BASE);

class FlowError extends Error {
  constructor(public code: string, public field?: string) { super(code); }
}

async function run<T>(fn: (tx: Tx) => Promise<T>): Promise<Result<T>> {
  const db = await getDb();
  try {
    return ok(await db.transaction(fn));
  } catch (e) {
    if (e instanceof FlowError) return err(e.code, undefined, e.field);
    console.error('[finance]', e);
    return err('generic');
  }
}

/** A day the accountant may write on: a real day, not in the future, and not inside a closed month. */
async function checkDay(tx: Tx, day: string, field = 'day') {
  if (!isDay(day)) throw new FlowError('day', field);
  if (day > ksaDay(new Date(Date.now() + 86_400_000))) throw new FlowError('future', field);
  // read through the transaction: the local database has one connection
  if (await isClosed(day, tx as unknown as Db)) throw new FlowError('closed', field);
}

/**
 * Dollars per unit on that day. A rate typed in the form wins for this document; when the currency has no rate at all
 * the typed one is also saved as that day's rate. Nothing typed and nothing saved: the form asks for one.
 */
async function resolveRate(tx: Tx, st: StaffRef, currency: string, day: string, typed?: number | null, field = 'rate') {
  if (!isCurrency(currency)) throw new FlowError('currency', 'currency');
  if (currency === BASE) return 1;
  const known = await financeRepo.rateOn(tx, currency, day);
  if (typed && typed > 0) {
    if (known === null) {
      await financeRepo.upsertRate(tx, { day, currency, rateUsd: typed.toFixed(8), createdBy: st.id });
      await audit(tx, { actorType: 'staff', actorId: st.id, action: 'rate.set', entity: 'exchange_rate', entityId: `${day}:${currency}`, diff: { rate: typed, from: 'form' } });
    }
    return typed;
  }
  if (known === null) throw new FlowError('rateMissing', field);
  return known;
}

async function newNo(prefix: string, exists: (no: string) => Promise<boolean>) {
  const yymm = ksaDay().slice(2, 7).replace('-', '');
  for (let i = 0; i < 20; i++) {
    const no = `${prefix}-${yymm}-${randomDigits(i < 10 ? 4 : 6)}`;
    if (!(await exists(no))) return no;
  }
  throw new Error('could not allocate a document number');
}

// ------------------------------------------------------------------ exchange rates

export async function setRate(st: StaffRef, v: { day: string; currency: string; rate: number }): Promise<Result<true>> {
  if (!(RATE_CURRENCIES as readonly string[]).includes(v.currency)) return err(v.currency === BASE ? 'usdRate' : 'currency', undefined, 'currency');
  if (!(v.rate > 0) || v.rate > 1_000_000) return err('rate', undefined, 'rate');
  return run(async (tx) => {
    await checkDay(tx, v.day);
    await financeRepo.upsertRate(tx, { day: v.day, currency: v.currency, rateUsd: v.rate.toFixed(8), createdBy: st.id });
    await audit(tx, { actorType: 'staff', actorId: st.id, action: 'rate.set', entity: 'exchange_rate', entityId: `${v.day}:${v.currency}`, diff: { rate: v.rate } });
    return true as const;
  });
}

/** The rate in force today for each currency (null when none was ever entered) and the day it was entered for. */
export async function latestRates(day = ksaDay()) {
  const out: Record<string, { rate: number; day: string } | null> = {};
  for (const c of RATE_CURRENCIES) {
    const r = await financeRepo.latestRate(c, day);
    out[c] = r && Number(r.rateUsd) > 0 ? { rate: Number(r.rateUsd), day: r.day } : null;
  }
  return out;
}
/** For forms: currency → rate of today (USD is 1, a currency without a rate is null). */
export async function formRates(): Promise<Record<string, number | null>> {
  const l = await latestRates();
  return { [BASE]: 1, ...Object.fromEntries(Object.entries(l).map(([c, r]) => [c, r?.rate ?? null])) };
}

// ------------------------------------------------------------------ categories

const DEFAULTS: { kind: Kind; nameAr: string; nameEn: string; key?: string }[] = [
  { kind: 'expense', nameAr: 'رواتب', nameEn: 'Salaries' },
  { kind: 'expense', nameAr: 'إيجار', nameEn: 'Rent' },
  { kind: 'expense', nameAr: 'خط الشحن', nameEn: 'Shipping line', key: 'shipping_costs' },
  { kind: 'expense', nameAr: 'تخليص جمركي', nameEn: 'Customs clearance' },
  { kind: 'expense', nameAr: 'نقل', nameEn: 'Transport' },
  { kind: 'expense', nameAr: 'رسوم ميناء', nameEn: 'Port fees' },
  { kind: 'expense', nameAr: 'عمولات بنكية', nameEn: 'Bank charges' },
  { kind: 'expense', nameAr: 'مصاريف مكتبية', nameEn: 'Office' },
  { kind: 'expense', nameAr: 'تسويق', nameEn: 'Marketing' },
  { kind: 'expense', nameAr: 'مصروفات أخرى', nameEn: 'Other expenses' },
  { kind: 'revenue', nameAr: 'إيرادات الشحن', nameEn: 'Shipping', key: 'revenue_shipping' },
  { kind: 'revenue', nameAr: 'عمولة الشراء', nameEn: 'Purchase commission', key: 'revenue_purchase' },
  { kind: 'revenue', nameAr: 'إيرادات أخرى', nameEn: 'Other revenues', key: 'revenue_other' },
];
/** The default category of each operation cost type (matched by the default English name; a renamed one is simply not matched). */
const COST_CATEGORY: Record<CostType, string> = { line: 'Shipping line', clearance: 'Customs clearance', transport: 'Transport', port: 'Port fees', other: 'Other expenses' };

/** First visit with an empty table: add the usual categories, linked to the system accounts that exist. */
export async function ensureDefaultCategories() {
  const db = await getDb();
  if (await financeRepo.categoryCount(db)) return;
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(7710021)`); // two first visits at once must not add them twice
    if (await financeRepo.categoryCount(tx)) return;
    const sys = await financeRepo.accountsBySystemKey(tx, DEFAULTS.flatMap((d) => (d.key ? [d.key] : [])));
    const byKey = new Map(sys.map((a) => [a.systemKey, a.id]));
    await financeRepo.insertCategories(tx, DEFAULTS.map((d) => ({ kind: d.kind, nameAr: d.nameAr, nameEn: d.nameEn, accountId: (d.key && byKey.get(d.key)) || null })));
  }).catch((e) => console.error('[finance] default categories', e));
}

export async function saveCategory(st: StaffRef, v: { id?: number; kind: string; nameAr: string; nameEn: string; accountId: string | null }): Promise<Result<{ id: number }>> {
  if (!(KINDS as readonly string[]).includes(v.kind)) return err('kind', undefined, 'kind');
  if (!v.nameAr || !v.nameEn) return err('name', undefined, 'nameAr');
  return run(async (tx) => {
    if (v.accountId) {
      const a = await financeRepo.account(tx, v.accountId);
      if (!a || !a.active || a.type !== v.kind) throw new FlowError('linkAccount', 'accountId');
    }
    let id = v.id;
    if (id) {
      const cur = await financeRepo.category(tx, id);
      if (!cur) throw new FlowError('notFound');
      if (cur.kind !== v.kind) throw new FlowError('kind', 'kind'); // a category never changes sides
      await financeRepo.updateCategory(tx, id, { nameAr: v.nameAr, nameEn: v.nameEn, accountId: v.accountId });
    } else {
      [{ id }] = await financeRepo.insertCategories(tx, [{ kind: v.kind, nameAr: v.nameAr, nameEn: v.nameEn, accountId: v.accountId }]);
    }
    await audit(tx, { actorType: 'staff', actorId: st.id, action: v.id ? 'fin_category.update' : 'fin_category.create', entity: 'fin_category', entityId: String(id), diff: { kind: v.kind, nameAr: v.nameAr, nameEn: v.nameEn, accountId: v.accountId } });
    return { id: id! };
  });
}

export async function setCategoryActive(st: StaffRef, id: number, active: boolean): Promise<Result<true>> {
  return run(async (tx) => {
    const r = await financeRepo.updateCategory(tx, id, { active });
    if (!r.length) throw new FlowError('notFound');
    await audit(tx, { actorType: 'staff', actorId: st.id, action: active ? 'fin_category.activate' : 'fin_category.deactivate', entity: 'fin_category', entityId: String(id) });
    return true as const;
  });
}

// ------------------------------------------------------------------ revenues and expenses

export type EntryInput = {
  kind: Kind; categoryId: number | null; day: string; amount: number; currency: string; rate?: number | null;
  cashAccountId: string | null; party: string | null; description: string; receiptFileId: string | null;
  costType?: CostType | null; containerId?: string | null; orderId?: string | null;
};

async function checkEntry(tx: Tx, v: EntryInput, opts: { keepCategory?: number | null } = {}) {
  if (!(v.amount > 0)) throw new FlowError('amount', 'amount');
  if (!v.description) throw new FlowError('description', 'description');
  if (v.categoryId) {
    const c = await financeRepo.category(tx, v.categoryId);
    // a category switched off later stays valid on the entry that already has it
    if (!c || c.kind !== v.kind || (!c.active && opts.keepCategory !== c.id)) throw new FlowError('category', 'categoryId');
  }
  if (v.cashAccountId) {
    const a = await financeRepo.account(tx, v.cashAccountId);
    if (!a || !a.isCash || !a.active) throw new FlowError('account', 'cashAccountId');
  }
}

async function insertEntry(tx: Tx, st: StaffRef, v: EntryInput) {
  await checkDay(tx, v.day);
  await checkEntry(tx, v);
  const rate = await resolveRate(tx, st, v.currency, v.day, v.rate);
  const approved = v.kind === 'revenue' || st.role === 'admin'; // revenues are recorded directly; the owner's own expense needs no second look
  const entryNo = await newNo(v.kind === 'expense' ? 'EX' : 'RV', (no) => financeRepo.entryNoExists(tx, no));
  const row = await financeRepo.insertEntry(tx, {
    entryNo, kind: v.kind, categoryId: v.categoryId, costType: v.costType ?? null, containerId: v.containerId ?? null, orderId: v.orderId ?? null,
    day: v.day, amount: v.amount.toFixed(2), currency: v.currency, rate: rate.toFixed(8), amountUsd: toUsd(v.amount, rate).toFixed(2),
    cashAccountId: v.cashAccountId, party: v.party, description: v.description, receiptFileId: v.receiptFileId,
    status: approved ? 'approved' : 'pending', createdBy: st.id,
    ...(approved && v.kind === 'expense' ? { decidedBy: st.id, decidedAt: new Date() } : {}),
  });
  await audit(tx, {
    actorType: 'staff', actorId: st.id, action: `fin_entry.${v.kind}.create`, entity: 'fin_entry', entityId: row.id,
    diff: { entryNo, day: v.day, amount: v.amount.toFixed(2), currency: v.currency, rate, status: approved ? 'approved' : 'pending', costType: v.costType ?? null, containerId: v.containerId ?? null, orderId: v.orderId ?? null },
  });
  if (!approved) await ringStaff(tx, 'expense.submitted', { entryId: row.id, entryNo, amount: v.amount.toFixed(2), currency: v.currency }, { by: st.id });
  return { id: row.id, entryNo, pending: !approved };
}

/** Record a revenue (counts at once) or an expense (waits for the owner unless the owner records it). */
export async function createEntry(st: StaffRef, v: EntryInput): Promise<Result<{ id: string; entryNo: string; pending: boolean }>> {
  return run((tx) => insertEntry(tx, st, v));
}

/** Change an entry that is still pending or was refused. A refused expense goes back to the owner. */
export async function updateEntry(st: StaffRef, id: string, v: Omit<EntryInput, 'kind' | 'costType' | 'containerId' | 'orderId'>): Promise<Result<{ pending: boolean }>> {
  return run(async (tx) => {
    const cur = await financeRepo.entryForUpdate(tx, id);
    if (!cur) throw new FlowError('notFound');
    if (cur.status === 'approved') throw new FlowError('locked');
    if (await isClosed(cur.day, tx as unknown as Db)) throw new FlowError('closed', 'day');
    await checkDay(tx, v.day);
    await checkEntry(tx, { ...v, kind: cur.kind as Kind }, { keepCategory: cur.categoryId });
    const rate = await resolveRate(tx, st, v.currency, v.day, v.rate);
    const approved = cur.kind === 'revenue' || st.role === 'admin';
    await financeRepo.updateEntry(tx, id, {
      categoryId: v.categoryId, day: v.day, amount: v.amount.toFixed(2), currency: v.currency, rate: rate.toFixed(8), amountUsd: toUsd(v.amount, rate).toFixed(2),
      cashAccountId: v.cashAccountId, party: v.party, description: v.description, receiptFileId: v.receiptFileId,
      status: approved ? 'approved' : 'pending',
      decidedBy: approved && cur.kind === 'expense' ? st.id : null, decidedAt: approved && cur.kind === 'expense' ? new Date() : null, decisionNote: null,
    });
    await audit(tx, {
      actorType: 'staff', actorId: st.id, action: 'fin_entry.update', entity: 'fin_entry', entityId: id,
      diff: { entryNo: cur.entryNo, before: { day: cur.day, amount: cur.amount, currency: cur.currency, rate: cur.rate, status: cur.status }, after: { day: v.day, amount: v.amount.toFixed(2), currency: v.currency, rate, status: approved ? 'approved' : 'pending' } },
    });
    if (!approved) await ringStaff(tx, 'expense.submitted', { entryId: id, entryNo: cur.entryNo, amount: v.amount.toFixed(2), currency: v.currency }, { by: st.id });
    return { pending: !approved };
  });
}

export async function deleteEntry(st: StaffRef, id: string): Promise<Result<true>> {
  return run(async (tx) => {
    const cur = await financeRepo.entryForUpdate(tx, id);
    if (!cur) throw new FlowError('notFound');
    if (cur.status === 'approved') throw new FlowError('locked');
    if (await isClosed(cur.day, tx as unknown as Db)) throw new FlowError('closed');
    await financeRepo.deleteEntry(tx, id);
    await audit(tx, { actorType: 'staff', actorId: st.id, action: 'fin_entry.delete', entity: 'fin_entry', entityId: id, diff: { entryNo: cur.entryNo, kind: cur.kind, day: cur.day, amount: cur.amount, currency: cur.currency, status: cur.status } });
    return true as const;
  });
}

/** The owner approves or refuses a pending expense. A refusal needs a note the accountant can act on. */
export async function decideExpense(st: StaffRef, id: string, approve: boolean, note: string | null): Promise<Result<{ entryNo: string }>> {
  if (st.role !== 'admin') return err('forbidden');
  if (!approve && !note) return err('note', undefined, 'note');
  return run(async (tx) => {
    const cur = await financeRepo.entryForUpdate(tx, id);
    if (!cur || cur.kind !== 'expense') throw new FlowError('notFound');
    if (cur.status !== 'pending') throw new FlowError('state');
    if (approve && (await isClosed(cur.day, tx as unknown as Db))) throw new FlowError('closed');
    await financeRepo.updateEntry(tx, id, { status: approve ? 'approved' : 'rejected', decidedBy: st.id, decidedAt: new Date(), decisionNote: note });
    await audit(tx, { actorType: 'staff', actorId: st.id, action: approve ? 'fin_entry.approve' : 'fin_entry.reject', entity: 'fin_entry', entityId: id, diff: { entryNo: cur.entryNo, amount: cur.amount, currency: cur.currency, amountUsd: cur.amountUsd, note } });
    // tell the accountant who recorded it (staffId = that one staff user, see notify/sender.ts)
    if (cur.createdBy && cur.createdBy !== st.id)
      await notifyStaff(tx, approve ? 'expense.approved' : 'expense.rejected', { staffId: cur.createdBy, entryId: id, entryNo: cur.entryNo, amount: cur.amount, currency: cur.currency, note });
    return { entryNo: cur.entryNo };
  });
}

/**
 * Take an approved entry out of the books: it becomes "rejected" with the reason. An approved expense: the owner only.
 * A revenue (never went through approval): the accountant may cancel their own record.
 */
export async function cancelEntry(st: StaffRef, id: string, note: string): Promise<Result<true>> {
  if (!note) return err('note', undefined, 'note');
  return run(async (tx) => {
    const cur = await financeRepo.entryForUpdate(tx, id);
    if (!cur) throw new FlowError('notFound');
    if (cur.status !== 'approved') throw new FlowError('state');
    if (cur.kind === 'expense' && st.role !== 'admin') throw new FlowError('forbidden');
    if (await isClosed(cur.day, tx as unknown as Db)) throw new FlowError('closed');
    await financeRepo.updateEntry(tx, id, { status: 'rejected', decidedBy: st.id, decidedAt: new Date(), decisionNote: note });
    await audit(tx, { actorType: 'staff', actorId: st.id, action: 'fin_entry.cancel', entity: 'fin_entry', entityId: id, diff: { entryNo: cur.entryNo, kind: cur.kind, amount: cur.amount, currency: cur.currency, amountUsd: cur.amountUsd, note } });
    return true as const;
  });
}

/** Number of expenses waiting for the owner (badge on the staff menu). One indexed count, asked once per request. */
export const pendingExpenseCount = cache(() => financeRepo.pendingExpenseCount());

export type EntryTotals = { revenueUsd: number; expenseUsd: number; pendingExpenseUsd: number; netUsd: number; count: number };
function foldSums(rows: { kind: string; status: string; n: number; usd: string }[]): EntryTotals {
  const t: EntryTotals = { revenueUsd: 0, expenseUsd: 0, pendingExpenseUsd: 0, netUsd: 0, count: 0 };
  for (const r of rows) {
    if (r.status !== 'rejected') t.count += r.n;
    if (r.status === 'approved' && r.kind === 'revenue') t.revenueUsd = round2(t.revenueUsd + Number(r.usd));
    if (r.status === 'approved' && r.kind === 'expense') t.expenseUsd = round2(t.expenseUsd + Number(r.usd));
    if (r.status === 'pending' && r.kind === 'expense') t.pendingExpenseUsd = round2(t.pendingExpenseUsd + Number(r.usd));
  }
  t.netUsd = round2(t.revenueUsd - t.expenseUsd);
  return t;
}
/** Dollar totals of the entries matching a filter (approved revenues and expenses, plus expenses still waiting). */
export const filteredTotals = async (f: EntryFilter) => foldSums(await financeRepo.entrySums(f));

/**
 * Recorded revenues and expenses between two Saudi days (YYYY-MM-DD, both included), in dollars.
 * Only approved entries count; `pendingExpenseUsd` is shown apart. `byCategory` is sorted by amount.
 */
export async function entryTotals(from: string, to: string) {
  const [sums, cats] = await Promise.all([financeRepo.entrySums({ from, to }), financeRepo.sumsByCategory(from, to)]);
  const byCategory = cats.map((c) => ({ kind: c.kind as Kind, categoryId: c.categoryId, nameAr: c.nameAr ?? '—', nameEn: c.nameEn ?? '—', count: c.n, usd: Number(c.usd) }))
    .sort((a, b) => b.usd - a.usd);
  return { ...foldSums(sums), byCategory };
}

// ------------------------------------------------------------------ operation costs

export type CostInput = Omit<EntryInput, 'kind' | 'categoryId' | 'containerId' | 'orderId' | 'costType'> & { target: 'container' | 'order'; containerId?: string | null; orderNo?: string | null; costType: CostType };

/** A cost of a container or of one order: an expense entry like any other (same approval), tagged with its type. */
export async function addCost(st: StaffRef, v: CostInput): Promise<Result<{ id: string; entryNo: string; pending: boolean }>> {
  if (!(COST_TYPES as readonly string[]).includes(v.costType)) return err('costType', undefined, 'costType');
  const cats = await financeRepo.categories({ kind: 'expense', activeOnly: true });
  const categoryId = cats.find((c) => c.nameEn === COST_CATEGORY[v.costType])?.id ?? null;
  return run(async (tx) => {
    let containerId: string | null = null;
    let orderId: string | null = null;
    if (v.target === 'container') {
      if (!v.containerId || !(await financeRepo.containerExists(tx, v.containerId))) throw new FlowError('container', 'containerId');
      containerId = v.containerId;
    } else {
      const o = v.orderNo ? await financeRepo.orderByNo(tx, v.orderNo) : null;
      if (!o) throw new FlowError('order', 'orderNo');
      orderId = o.id;
    }
    return insertEntry(tx, st, { ...v, kind: 'expense', categoryId, containerId, orderId });
  });
}

/** Containers with their recorded costs and how the approved total divides between their customers. */
export async function costsOverview(q?: string) {
  const list = await financeRepo.containersWithCosts(q);
  const ids = list.map((c) => c.id);
  const [entries, loads] = await Promise.all([financeRepo.containerCostEntries(ids), financeRepo.containerLoads(ids)]);
  return list.map((c) => {
    const mine = entries.filter((e) => e.containerId === c.id);
    // only costs of the whole container are shared; one tied to an order as well belongs to that order alone
    const sharedUsd = round2(mine.filter((e) => e.status === 'approved' && !e.orderId).reduce((a, e) => a + Number(e.amountUsd), 0));
    const split = splitByLoad(loads.filter((l) => l.containerId === c.id));
    return {
      ...c, approvedUsd: Number(c.approvedUsd), pendingUsd: Number(c.pendingUsd), entries: mine, sharedUsd, basis: split.basis,
      split: split.rows.map((r) => ({ ...r, costUsd: round2(sharedUsd * r.share) })),
    };
  });
}

// ------------------------------------------------------------------ transfers between accounts

export type TransferInput = { fromAccountId: string; toAccountId: string; sentOn: string; amount: number; currency: string; rate?: number | null; reference: string | null; note: string | null; receiptFileId: string | null };

export async function createTransfer(st: StaffRef, v: TransferInput): Promise<Result<{ id: string; transferNo: string }>> {
  if (!(v.amount > 0)) return err('amount', undefined, 'amount');
  if (v.fromAccountId === v.toAccountId) return err('sameAccount', undefined, 'toAccountId');
  return run(async (tx) => {
    for (const [id, field] of [[v.fromAccountId, 'fromAccountId'], [v.toAccountId, 'toAccountId']] as const) {
      const a = await financeRepo.account(tx, id);
      if (!a || !a.isCash || !a.active) throw new FlowError('account', field);
    }
    await checkDay(tx, v.sentOn, 'sentOn');
    const rate = await resolveRate(tx, st, v.currency, v.sentOn, v.rate);
    const transferNo = await newNo('TR', (no) => financeRepo.transferNoExists(tx, no));
    const row = await financeRepo.insertTransfer(tx, {
      transferNo, fromAccountId: v.fromAccountId, toAccountId: v.toAccountId, sentOn: v.sentOn, sentAmount: v.amount.toFixed(2), sentCurrency: v.currency,
      sentRate: rate.toFixed(8), reference: v.reference, note: v.note, receiptFileId: v.receiptFileId, status: 'sent', createdBy: st.id,
    });
    await audit(tx, { actorType: 'staff', actorId: st.id, action: 'fin_transfer.create', entity: 'fin_transfer', entityId: row.id, diff: { transferNo, from: v.fromAccountId, to: v.toAccountId, sentOn: v.sentOn, amount: v.amount.toFixed(2), currency: v.currency, rate } });
    return row;
  });
}

/** Does what arrived agree with what was sent? Within 1% in dollars, or the very same amount in the same currency. */
export function compareTransfer(sent: { amount: number; currency: string; rate: number }, got: { amount: number; currency: string; rate: number }) {
  const sentUsd = toUsd(sent.amount, sent.rate);
  const gotUsd = toUsd(got.amount, got.rate);
  const differenceUsd = round2(gotUsd - sentUsd);
  const same = sent.currency === got.currency && Math.abs(sent.amount - got.amount) < 0.005;
  const matched = same || Math.abs(differenceUsd) <= Math.abs(sentUsd) * 0.01;
  return { matched, differenceUsd: same ? 0 : differenceUsd };
}

/** Record (or correct) what was received. Sets matched or mismatch with the dollar difference. */
export async function receiveTransfer(st: StaffRef, id: string, v: { receivedOn: string; amount: number; currency: string; rate?: number | null }): Promise<Result<{ matched: boolean; differenceUsd: number }>> {
  if (!(v.amount > 0)) return err('amount', undefined, 'amount');
  return run(async (tx) => {
    const cur = await financeRepo.transferForUpdate(tx, id);
    if (!cur) throw new FlowError('notFound');
    if (cur.status === 'matched') throw new FlowError('state');
    if (cur.receivedOn && (await isClosed(cur.receivedOn, tx as unknown as Db))) throw new FlowError('closed', 'receivedOn');
    await checkDay(tx, v.receivedOn, 'receivedOn');
    if (v.receivedOn < cur.sentOn) throw new FlowError('beforeSent', 'receivedOn');
    const rate = await resolveRate(tx, st, v.currency, v.receivedOn, v.rate);
    const c = compareTransfer({ amount: Number(cur.sentAmount), currency: cur.sentCurrency, rate: Number(cur.sentRate) }, { amount: v.amount, currency: v.currency, rate });
    await financeRepo.updateTransfer(tx, id, {
      receivedOn: v.receivedOn, receivedAmount: v.amount.toFixed(2), receivedCurrency: v.currency, receivedRate: rate.toFixed(8),
      status: c.matched ? 'matched' : 'mismatch', differenceUsd: c.differenceUsd.toFixed(2),
      matchedBy: c.matched ? st.id : null, // on a mismatch this stays empty until someone accepts the difference
    });
    await audit(tx, { actorType: 'staff', actorId: st.id, action: cur.status === 'sent' ? 'fin_transfer.receive' : 'fin_transfer.correct', entity: 'fin_transfer', entityId: id, diff: { transferNo: cur.transferNo, receivedOn: v.receivedOn, amount: v.amount.toFixed(2), currency: v.currency, rate, ...c } });
    return c;
  });
}

/** Keep a mismatch as it is, with the reason (bank fees, a rate difference…). It stays "mismatch"; `matchedBy` records who accepted it. */
export async function acceptMismatch(st: StaffRef, id: string, note: string): Promise<Result<true>> {
  if (!note) return err('note', undefined, 'note');
  return run(async (tx) => {
    const cur = await financeRepo.transferForUpdate(tx, id);
    if (!cur) throw new FlowError('notFound');
    if (cur.status !== 'mismatch') throw new FlowError('state');
    await financeRepo.updateTransfer(tx, id, { note: [cur.note, note].filter(Boolean).join('\n'), matchedBy: st.id });
    await audit(tx, { actorType: 'staff', actorId: st.id, action: 'fin_transfer.accept_mismatch', entity: 'fin_transfer', entityId: id, diff: { transferNo: cur.transferNo, differenceUsd: cur.differenceUsd, note } });
    return true as const;
  });
}

/** A transfer recorded by mistake can be removed while nothing was received against it. */
export async function deleteTransfer(st: StaffRef, id: string): Promise<Result<true>> {
  return run(async (tx) => {
    const cur = await financeRepo.transferForUpdate(tx, id);
    if (!cur) throw new FlowError('notFound');
    if (cur.status !== 'sent') throw new FlowError('state');
    if (await isClosed(cur.sentOn, tx as unknown as Db)) throw new FlowError('closed');
    await financeRepo.deleteTransfer(tx, id);
    await audit(tx, { actorType: 'staff', actorId: st.id, action: 'fin_transfer.delete', entity: 'fin_transfer', entityId: id, diff: { transferNo: cur.transferNo, sentOn: cur.sentOn, amount: cur.sentAmount, currency: cur.sentCurrency } });
    return true as const;
  });
}
