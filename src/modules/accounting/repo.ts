import 'server-only';
import { and, asc, count, desc, eq, exists, gte, ilike, inArray, lt, lte, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb, schema as s } from '@/db';
import { qWhere } from '@/lib/search-sql';
import type { AccountRow } from './shared';

export type Db = Awaited<ReturnType<typeof getDb>>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type Conn = Db | Tx;

const acc = s.accounts;
const je = s.journalEntries;
const jl = s.journalLines;
const accountCols = {
  id: acc.id, code: acc.code, nameAr: acc.nameAr, nameEn: acc.nameEn, type: acc.type, parentId: acc.parentId, isCash: acc.isCash,
  currency: acc.currency, country: acc.country, systemKey: acc.systemKey, active: acc.active,
};
const num = (v: unknown) => Number(v ?? 0);

export type Sums = Map<string, { debit: number; credit: number }>;
export type LedgerLine = {
  id: number; entryId: string; entryNo: string; day: string; memo: string; source: string; debit: number; credit: number;
  amount: number; currency: string; note: string | null; customerName: string | null; customerCode: string | null;
};

export const accountingRepo = {
  // ---------------------------------------------------------------- accounts
  async accounts(db?: Conn): Promise<AccountRow[]> {
    const d = db ?? (await getDb());
    return d.select(accountCols).from(acc).orderBy(asc(acc.code));
  },
  async account(id: string, db?: Conn): Promise<AccountRow | null> {
    const d = db ?? (await getDb());
    const [r] = await d.select(accountCols).from(acc).where(eq(acc.id, id)).limit(1);
    return r ?? null;
  },
  async accountByCode(code: string, db?: Conn) {
    const d = db ?? (await getDb());
    const [r] = await d.select({ id: acc.id }).from(acc).where(eq(acc.code, code)).limit(1);
    return r ?? null;
  },
  async accountsByIds(ids: string[], db?: Conn): Promise<AccountRow[]> {
    if (!ids.length) return [];
    const d = db ?? (await getDb());
    return d.select(accountCols).from(acc).where(inArray(acc.id, ids));
  },
  async accountUsage(id: string, db?: Conn) {
    const d = db ?? (await getDb());
    const [[l], [c]] = await Promise.all([
      d.select({ n: count() }).from(jl).where(eq(jl.accountId, id)),
      d.select({ n: count() }).from(acc).where(eq(acc.parentId, id)),
    ]);
    return { lines: l.n, children: c.n };
  },

  // ---------------------------------------------------------------- balances
  /** Debit and credit totals in dollars per account, for entries dated inside the given bounds (all optional). */
  async sums(f: { from?: string; to?: string; before?: string; customerId?: string; accountId?: string } = {}, db?: Conn): Promise<Sums> {
    const d = db ?? (await getDb());
    const conds: SQL[] = [];
    if (f.from) conds.push(gte(je.day, f.from));
    if (f.to) conds.push(lte(je.day, f.to));
    if (f.before) conds.push(lt(je.day, f.before));
    if (f.customerId) conds.push(eq(jl.customerId, f.customerId));
    if (f.accountId) conds.push(eq(jl.accountId, f.accountId));
    const rows = await d.select({ accountId: jl.accountId, debit: sql<string>`coalesce(sum(${jl.debit}), 0)`, credit: sql<string>`coalesce(sum(${jl.credit}), 0)` })
      .from(jl).innerJoin(je, eq(je.id, jl.entryId)).where(conds.length ? and(...conds) : undefined).groupBy(jl.accountId);
    return new Map(rows.map((r) => [r.accountId, { debit: num(r.debit), credit: num(r.credit) }]));
  },
  /** Per account and currency: money in minus money out in that currency (for cash boxes and banks), up to a day. */
  async currencySums(to?: string, db?: Conn) {
    const d = db ?? (await getDb());
    const rows = await d.select({
      accountId: jl.accountId, currency: jl.currency, lines: count(),
      net: sql<string>`coalesce(sum(case when ${jl.debit} > 0 then ${jl.amount} else -${jl.amount} end), 0)`,
    }).from(jl).innerJoin(je, eq(je.id, jl.entryId)).innerJoin(acc, eq(acc.id, jl.accountId))
      .where(and(eq(acc.isCash, true), to ? lte(je.day, to) : undefined)).groupBy(jl.accountId, jl.currency);
    return rows.map((r) => ({ accountId: r.accountId, currency: r.currency, lines: r.lines, net: num(r.net) }));
  },

  // ---------------------------------------------------------------- journal
  /** One page of the journal (newest first) and how many entries match the filter. */
  async entries(f: { from?: string; to?: string; source?: string; q?: string; page: number; size: number }) {
    const d = await getDb();
    const conds: SQL[] = [];
    if (f.from) conds.push(gte(je.day, f.from));
    if (f.to) conds.push(lte(je.day, f.to));
    if (f.source) conds.push(eq(je.source, f.source));
    // the search looks in the entry itself and in its lines (account code and name, the line's note, the customer)
    if (f.q) {
      const inLines = exists(d.select({ x: sql`1` }).from(jl).innerJoin(acc, eq(acc.id, jl.accountId)).leftJoin(s.customers, eq(s.customers.id, jl.customerId))
        .where(and(eq(jl.entryId, je.id), qWhere(f.q, [acc.code, acc.nameAr, acc.nameEn, jl.note, s.customers.fullName, s.customers.accountCode]))));
      conds.push(or(qWhere(f.q, [je.entryNo, je.memo]), inLines)!);
    }
    const where = conds.length ? and(...conds) : undefined;
    const [rows, [{ n }]] = await Promise.all([
      d.select({
        id: je.id, entryNo: je.entryNo, day: je.day, memo: je.memo, source: je.source, reversedId: je.reversedId,
        total: sql<string>`coalesce(sum(${jl.debit}), 0)`,
      }).from(je).leftJoin(jl, eq(jl.entryId, je.id)).where(where)
        .groupBy(je.id).orderBy(desc(je.day), desc(je.createdAt), desc(je.id)).limit(f.size).offset((f.page - 1) * f.size),
      d.select({ n: count() }).from(je).where(where),
    ]);
    return { rows: rows.map((r) => ({ ...r, total: num(r.total) })), total: n };
  },
  async entry(id: string, db?: Conn) {
    const d = db ?? (await getDb());
    const [e] = await d.select({ entry: je, staffName: s.staffUsers.name }).from(je).leftJoin(s.staffUsers, eq(s.staffUsers.id, je.createdBy)).where(eq(je.id, id)).limit(1);
    if (!e) return null;
    const [lines, [by], cancels] = await Promise.all([
      d.select({
        id: jl.id, accountId: jl.accountId, code: acc.code, nameAr: acc.nameAr, nameEn: acc.nameEn, debit: jl.debit, credit: jl.credit,
        currency: jl.currency, amount: jl.amount, rate: jl.rate, customerId: jl.customerId, note: jl.note,
        customerName: s.customers.fullName, customerCode: s.customers.accountCode,
      }).from(jl).innerJoin(acc, eq(acc.id, jl.accountId)).leftJoin(s.customers, eq(s.customers.id, jl.customerId)).where(eq(jl.entryId, id)).orderBy(asc(jl.id)),
      d.select({ id: je.id, entryNo: je.entryNo }).from(je).where(eq(je.reversedId, id)).limit(1),
      e.entry.reversedId ? d.select({ id: je.id, entryNo: je.entryNo }).from(je).where(eq(je.id, e.entry.reversedId)).limit(1) : Promise.resolve([]),
    ]);
    return { ...e.entry, staffName: e.staffName, lines, reversedBy: by ?? null, cancels: cancels[0] ?? null };
  },
  async rawLines(entryId: string, db: Conn) {
    return db.select().from(jl).where(eq(jl.entryId, entryId)).orderBy(asc(jl.id));
  },
  async sourceExists(db: Conn, source: string, sourceId: string) {
    const [r] = await db.select({ id: je.id }).from(je).where(and(eq(je.source, source), eq(je.sourceId, sourceId))).limit(1);
    return !!r;
  },

  // ---------------------------------------------------------------- ledger
  async ledgerLines(f: { accountId: string; from: string; to: string; customerId?: string; limit?: number }): Promise<LedgerLine[]> {
    const d = await getDb();
    const rows = await d.select({
      id: jl.id, entryId: je.id, entryNo: je.entryNo, day: je.day, memo: je.memo, source: je.source, debit: jl.debit, credit: jl.credit,
      amount: jl.amount, currency: jl.currency, note: jl.note, customerName: s.customers.fullName, customerCode: s.customers.accountCode,
    }).from(jl).innerJoin(je, eq(je.id, jl.entryId)).leftJoin(s.customers, eq(s.customers.id, jl.customerId))
      .where(and(eq(jl.accountId, f.accountId), gte(je.day, f.from), lte(je.day, f.to), f.customerId ? eq(jl.customerId, f.customerId) : undefined))
      .orderBy(asc(je.day), asc(je.createdAt), asc(jl.id)).limit(f.limit ?? 5000);
    return rows.map((r) => ({ ...r, debit: num(r.debit), credit: num(r.credit), amount: num(r.amount) }));
  },

  // ---------------------------------------------------------------- customers (optional party on a line)
  async customerOptions(limit = 1000) {
    const d = await getDb();
    return d.select({ id: s.customers.id, code: s.customers.accountCode, name: s.customers.fullName }).from(s.customers).orderBy(asc(s.customers.accountCode)).limit(limit);
  },
  async customerByCode(code: string, db?: Conn) {
    const d = db ?? (await getDb());
    const [r] = await d.select({ id: s.customers.id, code: s.customers.accountCode, name: s.customers.fullName }).from(s.customers).where(ilike(s.customers.accountCode, code)).limit(1);
    return r ?? null;
  },

  // ---------------------------------------------------------------- vouchers
  /** One page of vouchers (newest first) and how many match the filter. */
  async vouchers(f: { kind?: string; from?: string; to?: string; q?: string; page: number; size: number }) {
    const d = await getDb();
    const counter = alias(acc, 'counter');
    const v = s.vouchers;
    const where = and(f.kind ? eq(v.kind, f.kind) : undefined, f.from ? gte(v.day, f.from) : undefined, f.to ? lte(v.day, f.to) : undefined,
      qWhere(f.q, [v.voucherNo, v.party, v.description, acc.code, acc.nameAr, acc.nameEn, counter.code, counter.nameAr, counter.nameEn]));
    const [rows, [{ n }]] = await Promise.all([
      d.select({
        id: v.id, voucherNo: v.voucherNo, kind: v.kind, day: v.day, amount: v.amount, currency: v.currency, amountUsd: v.amountUsd, party: v.party, description: v.description,
        cashCode: acc.code, cashAr: acc.nameAr, cashEn: acc.nameEn, counterCode: counter.code, counterAr: counter.nameAr, counterEn: counter.nameEn,
      }).from(v).innerJoin(acc, eq(acc.id, v.cashAccountId)).innerJoin(counter, eq(counter.id, v.counterAccountId))
        .where(where).orderBy(desc(v.day), desc(v.createdAt), desc(v.id)).limit(f.size).offset((f.page - 1) * f.size),
      d.select({ n: count() }).from(v).innerJoin(acc, eq(acc.id, v.cashAccountId)).innerJoin(counter, eq(counter.id, v.counterAccountId)).where(where),
    ]);
    return { rows, total: n };
  },
  async voucher(id: string) {
    const d = await getDb();
    const counter = alias(acc, 'counter');
    const v = s.vouchers;
    const [r] = await d.select({
      voucher: v, cashCode: acc.code, cashAr: acc.nameAr, cashEn: acc.nameEn, counterCode: counter.code, counterAr: counter.nameAr, counterEn: counter.nameEn,
      customerName: s.customers.fullName, customerCode: s.customers.accountCode, staffName: s.staffUsers.name, entryId: je.id, entryNo: je.entryNo,
    }).from(v).innerJoin(acc, eq(acc.id, v.cashAccountId)).innerJoin(counter, eq(counter.id, v.counterAccountId))
      .leftJoin(s.customers, eq(s.customers.id, v.customerId)).leftJoin(s.staffUsers, eq(s.staffUsers.id, v.createdBy))
      .leftJoin(je, and(eq(je.source, 'voucher'), eq(je.sourceId, sql`${v.id}::text`)))
      .where(eq(v.id, id)).limit(1);
    return r ?? null;
  },
  async voucherNoExists(db: Conn, no: string) {
    const [r] = await db.select({ n: count() }).from(s.vouchers).where(eq(s.vouchers.voucherNo, no));
    return r.n > 0;
  },

  // ---------------------------------------------------------------- periods
  async periods() {
    const d = await getDb();
    const month = sql<string>`to_char(${je.day}, 'YYYY-MM')`;
    const [activity, closed] = await Promise.all([
      d.select({ month, entries: sql<number>`count(distinct ${je.id})::int`, debit: sql<string>`coalesce(sum(${jl.debit}), 0)` })
        .from(je).leftJoin(jl, eq(jl.entryId, je.id)).groupBy(month),
      d.select({ month: s.finPeriods.month, closedAt: s.finPeriods.closedAt, staffName: s.staffUsers.name })
        .from(s.finPeriods).leftJoin(s.staffUsers, eq(s.staffUsers.id, s.finPeriods.closedBy)),
    ]);
    return { activity: activity.map((a) => ({ month: a.month, entries: Number(a.entries), debit: num(a.debit) })), closed };
  },
};
