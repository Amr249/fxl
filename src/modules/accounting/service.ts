import 'server-only';
import { eq } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { randomDigits } from '@/lib/crypto';
import { err, ok, type Result } from '@/lib/result';
import { ksaDay, toUsd } from '@/modules/finance/fx';
import { audit } from '@/modules/notify';
import { isClosed } from './periods';
import { ensureChart, imbalance, insertEntry, reverseEntry, settle, type LineIn } from './posting';
import { accountingRepo, type Conn } from './repo';
import { CASH_COUNTRIES, CUR, isAccountType, isMonth, monthEnd } from './shared';
import { syncJournal } from './sync';

type Actor = { id: string; role: string };
const isCur = (v: string) => (CUR as readonly string[]).includes(v);

// ---------------------------------------------------------------- chart of accounts
export type AccountInput = {
  id?: string; code: string; nameAr: string; nameEn: string; type: string; parentId: string | null; isCash: boolean; currency: string | null; country: string | null; active: boolean;
};

export async function saveAccount(staff: Actor, o: AccountInput): Promise<Result<{ id: string }>> {
  const db = await getDb();
  await ensureChart(db);
  if (!isAccountType(o.type)) return err('type', undefined, 'type');
  const all = await accountingRepo.accounts(db);
  const current = o.id ? all.find((a) => a.id === o.id) : undefined;
  if (o.id && !current) return err('notFound');
  if (all.some((a) => a.code === o.code && a.id !== o.id)) return err('codeTaken', undefined, 'code');
  if (o.isCash && (o.type !== 'asset' || !o.currency || !isCur(o.currency) || !o.country || !(CASH_COUNTRIES as readonly string[]).includes(o.country)))
    return err('cashFields', undefined, o.type !== 'asset' ? 'type' : 'currency');
  if (o.parentId) {
    const parent = all.find((a) => a.id === o.parentId);
    if (!parent || parent.type !== o.type) return err('parent', undefined, 'parentId');
    // the parent may not sit under this account
    for (let p: typeof parent | undefined = parent, i = 0; p && i < 50; p = all.find((a) => a.id === p!.parentId), i++)
      if (p.id === o.id) return err('parent', undefined, 'parentId');
  }
  if (current) {
    const usage = await accountingRepo.accountUsage(current.id, db);
    if (current.systemKey && (o.type !== current.type || !o.active)) return err('systemAccount', undefined, o.active ? 'type' : 'active');
    if (current.systemKey === 'cash_main' && !o.isCash) return err('systemAccount', undefined, 'isCash');
    if (usage.lines && o.type !== current.type) return err('typeHasLines', undefined, 'type');
    if (usage.lines && current.isCash && (o.currency ?? null) !== current.currency) return err('currencyHasLines', undefined, 'currency');
    if (usage.children && o.type !== current.type) return err('typeHasChildren', undefined, 'type');
  }
  const values = {
    code: o.code, nameAr: o.nameAr, nameEn: o.nameEn, type: o.type, parentId: o.parentId, isCash: o.isCash,
    currency: o.isCash ? o.currency : null, country: o.isCash ? o.country : null, active: o.active,
  };
  try {
    return await db.transaction(async (tx) => {
      let id = current?.id;
      if (id) await tx.update(s.accounts).set(values).where(eq(s.accounts.id, id));
      else [{ id }] = await tx.insert(s.accounts).values(values).returning({ id: s.accounts.id });
      await audit(tx, { actorType: 'staff', actorId: staff.id, action: current ? 'account.update' : 'account.create', entity: 'account', entityId: id!, diff: values });
      return ok({ id: id! });
    });
  } catch {
    return err('codeTaken', undefined, 'code'); // two people saving the same code at once
  }
}

/** Only an account nothing was ever posted to can be removed; the others are deactivated. */
export async function deleteAccount(staff: Actor, id: string): Promise<Result<true>> {
  const db = await getDb();
  const a = await accountingRepo.account(id, db);
  if (!a) return err('notFound');
  if (a.systemKey) return err('systemAccount');
  const usage = await accountingRepo.accountUsage(id, db);
  if (usage.lines || usage.children) return err('accountInUse');
  try {
    await db.transaction(async (tx) => {
      await tx.delete(s.accounts).where(eq(s.accounts.id, id));
      await audit(tx, { actorType: 'staff', actorId: staff.id, action: 'account.delete', entity: 'account', entityId: id, diff: { code: a.code, nameAr: a.nameAr } });
    });
  } catch {
    return err('accountInUse'); // still used by a category, a voucher, an expense or a transfer
  }
  return ok(true);
}

// ---------------------------------------------------------------- journal
export type ManualLine = { accountId: string; side: 'debit' | 'credit'; amount: number; currency: string; rate: number; customerCode?: string | null; note?: string | null };

async function dayOpen(day: string, db: Conn): Promise<Result<true>> {
  if (day > ksaDay()) return err('futureDay', undefined, 'day');
  if (await isClosed(day, db)) return err('closedMonth', { month: day.slice(0, 7) }, 'day');
  return ok(true);
}

/** Manual journal entry. It must balance in dollars; a cent or two of rounding goes on the last line. */
export async function postManualEntry(staff: Actor, o: { day: string; memo: string; lines: ManualLine[] }): Promise<Result<{ id: string; entryNo: string }>> {
  const db = await getDb();
  await ensureChart(db);
  const open = await dayOpen(o.day, db);
  if (!open.ok) return open;
  if (o.lines.length < 2) return err('fewLines', undefined, 'lines');
  const accounts = new Map((await accountingRepo.accountsByIds([...new Set(o.lines.map((l) => l.accountId))], db)).map((a) => [a.id, a]));
  const lines: LineIn[] = [];
  for (const l of o.lines) {
    const a = accounts.get(l.accountId);
    if (!a || !a.active) return err('account', undefined, 'lines');
    if (!isCur(l.currency)) return err('currency', undefined, 'lines');
    const rate = l.currency === 'USD' ? 1 : l.rate;
    if (!(rate > 0) || !(l.amount > 0)) return err('amount', undefined, 'lines');
    let customerId: string | null = null;
    if (l.customerCode) {
      const c = await accountingRepo.customerByCode(l.customerCode, db);
      if (!c) return err('customer', { code: l.customerCode }, 'lines');
      customerId = c.id;
    }
    lines.push({ accountId: a.id, side: l.side, amount: l.amount, currency: l.currency, rate, usd: toUsd(l.amount, rate), customerId, note: l.note ?? null });
  }
  if (lines.some((l) => l.usd <= 0)) return err('amount', undefined, 'lines');
  const settled = settle(lines);
  if (!settled) return err('unbalanced', { diff: Math.abs(imbalance(lines)).toFixed(2) }, 'lines');
  const row = await db.transaction(async (tx) => {
    const e = await insertEntry(tx, { day: o.day, memo: o.memo, source: 'manual', createdBy: staff.id, lines: settled });
    if (e) await audit(tx, { actorType: 'staff', actorId: staff.id, action: 'journal.post', entity: 'journal_entry', entityId: e.id, diff: { entryNo: e.entryNo, day: o.day, memo: o.memo } });
    return e;
  });
  return row ? ok(row) : err('generic');
}

/** An entry is never edited: it is cancelled by a new entry that swaps its sides. Manual entries and vouchers only; automatic entries follow their document. */
export async function cancelEntry(staff: Actor, o: { entryId: string; day: string; reason: string }): Promise<Result<{ id: string; entryNo: string }>> {
  const db = await getDb();
  const e = await accountingRepo.entry(o.entryId, db);
  if (!e) return err('notFound');
  if (e.source !== 'manual' && e.source !== 'voucher') return err('automaticEntry');
  if (e.reversedBy) return err('alreadyCancelled');
  if (o.day < e.day) return err('cancelBefore', undefined, 'day');
  const open = await dayOpen(o.day, db);
  if (!open.ok) return open;
  const row = await db.transaction(async (tx) => {
    const r = await reverseEntry(tx, e.id, { day: o.day, memo: `${e.entryNo} · ${o.reason}`, createdBy: staff.id });
    if (r) await audit(tx, { actorType: 'staff', actorId: staff.id, action: 'journal.cancel', entity: 'journal_entry', entityId: e.id, diff: { entryNo: e.entryNo, by: r.entryNo, reason: o.reason } });
    return r;
  });
  return row ? ok(row) : err('alreadyCancelled');
}

// ---------------------------------------------------------------- vouchers
export type VoucherInput = {
  kind: 'receipt' | 'payment'; cashAccountId: string; counterAccountId: string; customerCode?: string | null; day: string;
  amount: number; currency: string; rate: number; party?: string | null; description: string;
};

/** Receipt voucher (money in) or payment voucher (money out). Its journal entry is written in the same transaction. */
export async function createVoucher(staff: Actor, o: VoucherInput): Promise<Result<{ id: string; voucherNo: string }>> {
  const db = await getDb();
  await ensureChart(db);
  const open = await dayOpen(o.day, db);
  if (!open.ok) return open;
  if (o.cashAccountId === o.counterAccountId) return err('sameAccount', undefined, 'counterAccountId');
  const [cash, counter] = await Promise.all([accountingRepo.account(o.cashAccountId, db), accountingRepo.account(o.counterAccountId, db)]);
  if (!cash || !cash.isCash || !cash.active) return err('cashAccount', undefined, 'cashAccountId');
  if (!counter || !counter.active) return err('account', undefined, 'counterAccountId');
  if (!isCur(o.currency)) return err('currency', undefined, 'currency');
  const rate = o.currency === 'USD' ? 1 : o.rate;
  if (!(rate > 0)) return err('rate', undefined, 'rate');
  const usd = toUsd(o.amount, rate);
  if (!(o.amount > 0) || usd <= 0) return err('amount', undefined, 'amount');
  let customerId: string | null = null;
  if (o.customerCode) {
    const c = await accountingRepo.customerByCode(o.customerCode, db);
    if (!c) return err('customer', { code: o.customerCode }, 'customerCode');
    customerId = c.id;
  }
  const base = { amount: o.amount, currency: o.currency, rate, usd };
  const cashLine: LineIn = { ...base, accountId: cash.id, side: o.kind === 'receipt' ? 'debit' : 'credit' };
  const otherLine: LineIn = { ...base, accountId: counter.id, side: o.kind === 'receipt' ? 'credit' : 'debit', customerId, note: o.party ?? null };
  const prefix = o.kind === 'receipt' ? 'RC' : 'PV';
  const yymm = o.day.slice(2, 4) + o.day.slice(5, 7);

  return db.transaction(async (tx) => {
    let voucherNo = '';
    for (let i = 0; i < 20 && !voucherNo; i++) {
      const no = `${prefix}-${yymm}-${randomDigits(i < 10 ? 4 : 6)}`;
      if (!(await accountingRepo.voucherNoExists(tx, no))) voucherNo = no;
    }
    if (!voucherNo) throw new Error('could not allocate a voucher number');
    const [v] = await tx.insert(s.vouchers).values({
      voucherNo, kind: o.kind, cashAccountId: cash.id, counterAccountId: counter.id, customerId, day: o.day, amount: o.amount.toFixed(2), currency: o.currency,
      rate: String(rate), amountUsd: usd.toFixed(2), party: o.party ?? null, description: o.description, createdBy: staff.id,
    }).returning({ id: s.vouchers.id });
    const e = await insertEntry(tx, {
      day: o.day, memo: `${voucherNo} ${o.description}`, source: 'voucher', sourceId: v.id, createdBy: staff.id,
      lines: o.kind === 'receipt' ? [cashLine, otherLine] : [otherLine, cashLine],
    });
    if (!e) throw new Error('voucher entry was not written');
    await audit(tx, { actorType: 'staff', actorId: staff.id, action: `voucher.${o.kind}`, entity: 'voucher', entityId: v.id, diff: { voucherNo, amount: o.amount, currency: o.currency, usd, entryNo: e.entryNo } });
    return ok({ id: v.id, voucherNo });
  });
}

// ---------------------------------------------------------------- period closing
/** Closes a month: posts what is still waiting first, and refuses while documents of that month have no exchange rate. */
export async function closeMonth(staff: Actor, month: string): Promise<Result<true>> {
  if (!isMonth(month)) return err('month');
  if (monthEnd(month) > ksaDay()) return err('monthNotOver');
  let sync;
  try { sync = await syncJournal(); } catch (e) { console.error('accounting sync failed', e); return err('syncFailed'); }
  const waiting = sync.waiting.filter((w) => w.day.startsWith(month)).length;
  if (waiting) return err('waitingRates', { n: waiting });
  if (sync.more) return err('syncMore');
  const db = await getDb();
  await db.transaction(async (tx) => {
    const [row] = await tx.insert(s.finPeriods).values({ month, closedBy: staff.id }).onConflictDoNothing().returning({ month: s.finPeriods.month });
    if (row) await audit(tx, { actorType: 'staff', actorId: staff.id, action: 'period.close', entity: 'fin_period', entityId: month });
  });
  return ok(true);
}

/** Management only. */
export async function reopenMonth(staff: Actor, month: string): Promise<Result<true>> {
  if (staff.role !== 'admin') return err('adminOnly');
  if (!isMonth(month)) return err('month');
  const db = await getDb();
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(s.finPeriods).where(eq(s.finPeriods.month, month)).returning({ month: s.finPeriods.month });
    if (row) await audit(tx, { actorType: 'staff', actorId: staff.id, action: 'period.reopen', entity: 'fin_period', entityId: month });
  });
  return ok(true);
}
