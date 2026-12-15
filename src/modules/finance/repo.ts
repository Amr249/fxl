import 'server-only';
import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, isNull, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb, schema as s } from '@/db';
import { qWhere } from '@/lib/search-sql';

type Db = Awaited<ReturnType<typeof getDb>>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Q = Db | Tx;

const { exchangeRates, accounts, finCategories, finEntries, finTransfers, staffUsers, orders, customers, containers, shipments, invoices, supplierPayments, packingLists } = s;
const decider = alias(staffUsers, 'decider');
const fromAcc = alias(accounts, 'from_acc');
const toAcc = alias(accounts, 'to_acc');

const like = (q: string) => `%${q.replace(/[%_\\]/g, (m) => '\\' + m)}%`;
const usd = (col: SQL) => sql<string>`coalesce(sum(${col}), 0)::text`;

export type EntryFilter = { kind?: string; categoryId?: number; status?: string; from?: string; to?: string; q?: string };
const entryWhere = (f: EntryFilter) => and(
  f.kind ? eq(finEntries.kind, f.kind) : undefined,
  f.categoryId ? eq(finEntries.categoryId, f.categoryId) : undefined,
  f.status ? eq(finEntries.status, f.status) : undefined,
  f.from ? gte(finEntries.day, f.from) : undefined,
  f.to ? lte(finEntries.day, f.to) : undefined,
  // the entry's own number, description and party, and the order or container the entry is tied to
  f.q ? or(
    qWhere(f.q, [finEntries.entryNo, finEntries.description, finEntries.party]),
    sql`exists (select 1 from orders o where o.id = ${finEntries.orderId} and o.order_no ilike ${like(f.q)})`,
    sql`exists (select 1 from containers k where k.id = ${finEntries.containerId} and k.number ilike ${like(f.q)})`,
  ) : undefined,
);

const entryCols = {
  id: finEntries.id, entryNo: finEntries.entryNo, kind: finEntries.kind, categoryId: finEntries.categoryId, costType: finEntries.costType,
  containerId: finEntries.containerId, orderId: finEntries.orderId, day: finEntries.day, amount: finEntries.amount, currency: finEntries.currency,
  rate: finEntries.rate, amountUsd: finEntries.amountUsd, cashAccountId: finEntries.cashAccountId, party: finEntries.party,
  description: finEntries.description, receiptFileId: finEntries.receiptFileId, status: finEntries.status, decidedAt: finEntries.decidedAt,
  decisionNote: finEntries.decisionNote, createdBy: finEntries.createdBy, createdAt: finEntries.createdAt,
  categoryAr: finCategories.nameAr, categoryEn: finCategories.nameEn,
  accountCode: accounts.code, accountAr: accounts.nameAr, accountEn: accounts.nameEn,
  creator: staffUsers.name, decider: decider.name, orderNo: orders.orderNo, containerNo: containers.number,
};
const entryFrom = (db: Q) => db.select(entryCols).from(finEntries)
  .leftJoin(finCategories, eq(finCategories.id, finEntries.categoryId))
  .leftJoin(accounts, eq(accounts.id, finEntries.cashAccountId))
  .leftJoin(staffUsers, eq(staffUsers.id, finEntries.createdBy))
  .leftJoin(decider, eq(decider.id, finEntries.decidedBy))
  .leftJoin(orders, eq(orders.id, finEntries.orderId))
  .leftJoin(containers, eq(containers.id, finEntries.containerId));

// When the operation happened: the order's last move to "completed", else its first issued invoice.
const opDate = sql`coalesce(
  (select max(h.created_at) from order_status_history h where h.order_id = ${orders.id} and h.to_status = 'completed'),
  (select min(i.issued_at) from invoices i where i.order_id = ${orders.id} and i.status not in ('void', 'draft'))
)`;
const hasInvoice = sql`exists (select 1 from invoices i where i.order_id = ${orders.id} and i.status not in ('void', 'draft'))`;

export type EntryRow = Awaited<ReturnType<typeof financeRepo.listEntries>>[number];
export type TransferRow = Awaited<ReturnType<typeof financeRepo.listTransfers>>[number];
export type CategoryRow = Awaited<ReturnType<typeof financeRepo.categories>>[number];
export type CashAccount = Awaited<ReturnType<typeof financeRepo.cashAccounts>>[number];

export const financeRepo = {
  // ---------------------------------------------------------------- exchange rates
  /** One page of the rate history (newest first) and how many rates there are. */
  async ratesPage(page: number, size: number, q?: string) {
    const db = await getDb();
    const where = qWhere(q, [exchangeRates.currency, sql`${exchangeRates.day}::text`, staffUsers.name]);
    const [rows, [c]] = await Promise.all([
      db.select({ id: exchangeRates.id, day: exchangeRates.day, currency: exchangeRates.currency, rateUsd: exchangeRates.rateUsd, by: staffUsers.name })
        .from(exchangeRates).leftJoin(staffUsers, eq(staffUsers.id, exchangeRates.createdBy))
        .where(where).orderBy(desc(exchangeRates.day), asc(exchangeRates.currency), desc(exchangeRates.id)).limit(size).offset((page - 1) * size),
      db.select({ n: sql<number>`count(*)::int` }).from(exchangeRates).leftJoin(staffUsers, eq(staffUsers.id, exchangeRates.createdBy)).where(where),
    ]);
    return { rows, total: c?.n ?? 0 };
  },
  async listRates(limit = 300) {
    const db = await getDb();
    return db.select({ id: exchangeRates.id, day: exchangeRates.day, currency: exchangeRates.currency, rateUsd: exchangeRates.rateUsd, by: staffUsers.name })
      .from(exchangeRates).leftJoin(staffUsers, eq(staffUsers.id, exchangeRates.createdBy))
      .orderBy(desc(exchangeRates.day), asc(exchangeRates.currency)).limit(limit);
  },
  /** Every rate, oldest first (small table): used to resolve many conversions in memory. */
  async allRates() {
    const db = await getDb();
    return db.select({ day: exchangeRates.day, currency: exchangeRates.currency, rateUsd: exchangeRates.rateUsd }).from(exchangeRates).orderBy(asc(exchangeRates.day));
  },
  async latestRate(currency: string, day: string) {
    const db = await getDb();
    const [r] = await db.select({ day: exchangeRates.day, rateUsd: exchangeRates.rateUsd }).from(exchangeRates)
      .where(and(eq(exchangeRates.currency, currency), lte(exchangeRates.day, day))).orderBy(desc(exchangeRates.day)).limit(1);
    return r ?? null;
  },
  /** The rate in force on a day, read inside the transaction. */
  async rateOn(db: Q, currency: string, day: string) {
    const [r] = await db.select({ rateUsd: exchangeRates.rateUsd }).from(exchangeRates)
      .where(and(eq(exchangeRates.currency, currency), lte(exchangeRates.day, day))).orderBy(desc(exchangeRates.day)).limit(1);
    const n = r ? Number(r.rateUsd) : NaN;
    return n > 0 ? n : null;
  },
  async upsertRate(db: Q, v: { day: string; currency: string; rateUsd: string; createdBy: string }) {
    await db.insert(exchangeRates).values(v)
      .onConflictDoUpdate({ target: [exchangeRates.day, exchangeRates.currency], set: { rateUsd: v.rateUsd, createdBy: v.createdBy, createdAt: new Date() } });
  },

  // ---------------------------------------------------------------- accounts (read only: the chart belongs to accounting)
  async cashAccounts() {
    const db = await getDb();
    return db.select({ id: accounts.id, code: accounts.code, nameAr: accounts.nameAr, nameEn: accounts.nameEn, currency: accounts.currency, country: accounts.country })
      .from(accounts).where(and(eq(accounts.isCash, true), eq(accounts.active, true))).orderBy(asc(accounts.code));
  },
  /** Revenue and expense accounts a category can be linked to. */
  async chartAccounts() {
    const db = await getDb();
    return db.select({ id: accounts.id, code: accounts.code, nameAr: accounts.nameAr, nameEn: accounts.nameEn, type: accounts.type })
      .from(accounts).where(and(inArray(accounts.type, ['revenue', 'expense']), eq(accounts.active, true), eq(accounts.isCash, false))).orderBy(asc(accounts.code));
  },
  async accountsBySystemKey(db: Q, keys: string[]) {
    return db.select({ id: accounts.id, systemKey: accounts.systemKey }).from(accounts).where(inArray(accounts.systemKey, keys));
  },
  async account(db: Q, id: string) {
    const [a] = await db.select({ id: accounts.id, type: accounts.type, isCash: accounts.isCash, active: accounts.active, currency: accounts.currency }).from(accounts).where(eq(accounts.id, id)).limit(1);
    return a ?? null;
  },

  // ---------------------------------------------------------------- categories
  async categories(o: { kind?: string; activeOnly?: boolean } = {}) {
    const db = await getDb();
    return db.select({
      id: finCategories.id, kind: finCategories.kind, nameAr: finCategories.nameAr, nameEn: finCategories.nameEn, accountId: finCategories.accountId,
      active: finCategories.active, accountCode: accounts.code, accountAr: accounts.nameAr, accountEn: accounts.nameEn,
    }).from(finCategories).leftJoin(accounts, eq(accounts.id, finCategories.accountId))
      .where(and(o.kind ? eq(finCategories.kind, o.kind) : undefined, o.activeOnly ? eq(finCategories.active, true) : undefined))
      .orderBy(asc(finCategories.kind), asc(finCategories.id));
  },
  async categoryCount(db: Q) {
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(finCategories);
    return r?.n ?? 0;
  },
  async category(db: Q, id: number) {
    const [c] = await db.select().from(finCategories).where(eq(finCategories.id, id)).limit(1);
    return c ?? null;
  },
  async insertCategories(db: Q, rows: (typeof finCategories.$inferInsert)[]) {
    return db.insert(finCategories).values(rows).returning({ id: finCategories.id });
  },
  async updateCategory(db: Q, id: number, set: Partial<typeof finCategories.$inferInsert>) {
    return db.update(finCategories).set(set).where(eq(finCategories.id, id)).returning({ id: finCategories.id });
  },

  // ---------------------------------------------------------------- revenues and expenses
  async entryNoExists(db: Q, no: string) {
    const [r] = await db.select({ id: finEntries.id }).from(finEntries).where(eq(finEntries.entryNo, no)).limit(1);
    return !!r;
  },
  async insertEntry(db: Q, v: typeof finEntries.$inferInsert) {
    const [r] = await db.insert(finEntries).values(v).returning({ id: finEntries.id, entryNo: finEntries.entryNo });
    return r;
  },
  async entry(id: string) {
    const db = await getDb();
    const [r] = await entryFrom(db).where(eq(finEntries.id, id)).limit(1);
    return r ?? null;
  },
  async entryForUpdate(tx: Tx, id: string) {
    const [r] = await tx.select().from(finEntries).where(eq(finEntries.id, id)).limit(1).for('update');
    return r ?? null;
  },
  async updateEntry(tx: Tx, id: string, set: Partial<typeof finEntries.$inferInsert>) {
    await tx.update(finEntries).set(set).where(eq(finEntries.id, id));
  },
  async deleteEntry(tx: Tx, id: string) {
    await tx.delete(finEntries).where(eq(finEntries.id, id));
  },
  async listEntries(f: EntryFilter, limit = 300) {
    const db = await getDb();
    return entryFrom(db).where(entryWhere(f)).orderBy(desc(finEntries.day), desc(finEntries.createdAt)).limit(limit);
  },
  /** One page of entries (newest first) and how many match the filter. */
  async entriesPage(f: EntryFilter, page: number, size: number) {
    const db = await getDb();
    const [rows, [c]] = await Promise.all([
      entryFrom(db).where(entryWhere(f)).orderBy(desc(finEntries.day), desc(finEntries.createdAt), desc(finEntries.id)).limit(size).offset((page - 1) * size),
      db.select({ n: sql<number>`count(*)::int` }).from(finEntries).where(entryWhere(f)),
    ]);
    return { rows, total: c?.n ?? 0 };
  },
  /** Dollar sums per kind and status for a filter (the status of the filter is ignored). */
  async entrySums(f: EntryFilter) {
    const db = await getDb();
    return db.select({ kind: finEntries.kind, status: finEntries.status, n: sql<number>`count(*)::int`, usd: usd(sql`${finEntries.amountUsd}`) })
      .from(finEntries).where(entryWhere({ ...f, status: undefined })).groupBy(finEntries.kind, finEntries.status);
  },
  /** Approved dollar sums per category between two days (both included). */
  async sumsByCategory(from: string, to: string) {
    const db = await getDb();
    return db.select({
      kind: finEntries.kind, categoryId: finEntries.categoryId, nameAr: finCategories.nameAr, nameEn: finCategories.nameEn,
      n: sql<number>`count(*)::int`, usd: usd(sql`${finEntries.amountUsd}`),
    }).from(finEntries).leftJoin(finCategories, eq(finCategories.id, finEntries.categoryId))
      .where(and(eq(finEntries.status, 'approved'), gte(finEntries.day, from), lte(finEntries.day, to)))
      .groupBy(finEntries.kind, finEntries.categoryId, finCategories.nameAr, finCategories.nameEn);
  },
  async pendingExpenses() {
    const db = await getDb();
    return entryFrom(db).where(and(eq(finEntries.kind, 'expense'), eq(finEntries.status, 'pending'))).orderBy(asc(finEntries.createdAt)).limit(200);
  },
  async pendingExpenseCount() {
    const db = await getDb();
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(finEntries).where(and(eq(finEntries.kind, 'expense'), eq(finEntries.status, 'pending')));
    return r?.n ?? 0;
  },

  // ---------------------------------------------------------------- operation costs
  async containerOptions(limit = 300) {
    const db = await getDb();
    return db.select({ id: containers.id, number: containers.number, carrier: containers.carrier }).from(containers).orderBy(desc(containers.createdAt)).limit(limit);
  },
  async containerExists(db: Q, id: string) {
    const [c] = await db.select({ id: containers.id }).from(containers).where(eq(containers.id, id)).limit(1);
    return !!c;
  },
  async orderByNo(db: Q, orderNo: string) {
    const [o] = await db.select({ id: orders.id, orderNo: orders.orderNo }).from(orders).where(eq(orders.orderNo, orderNo)).limit(1);
    return o ?? null;
  },
  /** Containers, newest first, with their recorded costs in dollars. */
  async containersWithCosts(q: string | undefined, limit = 60) {
    const db = await getDb();
    const sum = (status: string) => sql<string>`(select coalesce(sum(e.amount_usd), 0)::text from fin_entries e where e.container_id = "containers"."id" and e.kind = 'expense' and e.status = ${status})`;
    return db.select({
      id: containers.id, number: containers.number, carrier: containers.carrier, type: containers.type, status: containers.status,
      departureOn: containers.departureOn, etaOn: containers.etaOn,
      approvedUsd: sum('approved'), pendingUsd: sum('pending'),
      loads: sql<number>`(select count(*)::int from shipments sh where sh.container_id = "containers"."id")`,
    }).from(containers)
      .where(q ? or(ilike(containers.number, like(q)), ilike(containers.carrier, like(q))) : undefined)
      .orderBy(desc(containers.createdAt)).limit(limit);
  },
  /** Cost entries of containers that are not refused (pending ones are shown, only approved ones count). */
  async containerCostEntries(containerIds: string[]) {
    if (!containerIds.length) return [];
    const db = await getDb();
    return db.select({
      id: finEntries.id, entryNo: finEntries.entryNo, containerId: finEntries.containerId, orderId: finEntries.orderId, costType: finEntries.costType,
      day: finEntries.day, amount: finEntries.amount, currency: finEntries.currency, amountUsd: finEntries.amountUsd, status: finEntries.status,
      description: finEntries.description,
    }).from(finEntries)
      .where(and(inArray(finEntries.containerId, containerIds), eq(finEntries.kind, 'expense'), ne(finEntries.status, 'rejected')))
      .orderBy(asc(finEntries.day), asc(finEntries.createdAt));
  },
  /** What each order loaded in the given containers: volume and weight, falling back to the packing list then the warehouse receipts. */
  async containerLoads(containerIds: string[]) {
    if (!containerIds.length) return [];
    const db = await getDb();
    const rows = await db.select({
      containerId: shipments.containerId, orderId: orders.id, orderNo: orders.orderNo, customerId: customers.id, customer: customers.fullName,
      accountCode: customers.accountCode, cbm: shipments.cbm, weightKg: shipments.weightKg, plCbm: packingLists.totalCbm, plKg: packingLists.totalKg,
      wrCbm: sql<string | null>`(select sum(w.cbm)::text from warehouse_receipts w where w.order_id = ${orders.id})`,
      wrKg: sql<string | null>`(select sum(w.weight_kg)::text from warehouse_receipts w where w.order_id = ${orders.id})`,
    }).from(shipments)
      .innerJoin(orders, eq(orders.id, shipments.orderId)).innerJoin(customers, eq(customers.id, orders.customerId))
      .leftJoin(packingLists, eq(packingLists.orderId, orders.id))
      .where(inArray(shipments.containerId, containerIds)).orderBy(asc(customers.fullName), asc(shipments.id));
    const pos = (v: string | number | null | undefined) => { const x = v == null ? NaN : Number(v); return x > 0 ? x : null; };
    return rows.map((r) => ({
      containerId: r.containerId!, orderId: r.orderId, orderNo: r.orderNo, customerId: r.customerId, customer: r.customer, accountCode: r.accountCode,
      cbm: pos(r.cbm) ?? pos(r.plCbm) ?? pos(r.wrCbm) ?? 0,
      weightKg: pos(r.weightKg) ?? pos(r.plKg) ?? pos(r.wrKg) ?? 0,
    }));
  },
  /** Latest costs recorded straight on an order. */
  /** One page of the costs recorded on an order (newest first) and how many there are. */
  async orderCostEntries(page: number, size: number, q?: string) {
    const db = await getDb();
    const where = and(eq(finEntries.kind, 'expense'), ne(finEntries.status, 'rejected'),
      qWhere(q, [finEntries.entryNo, orders.orderNo, customers.fullName, customers.accountCode, customers.companyName], { phone: [customers.phone] }));
    const [rows, [c]] = await Promise.all([
      db.select({
        id: finEntries.id, entryNo: finEntries.entryNo, orderId: finEntries.orderId, orderNo: orders.orderNo, customer: customers.fullName, costType: finEntries.costType,
        day: finEntries.day, amount: finEntries.amount, currency: finEntries.currency, amountUsd: finEntries.amountUsd, status: finEntries.status,
      }).from(finEntries)
        .innerJoin(orders, eq(orders.id, finEntries.orderId)).innerJoin(customers, eq(customers.id, orders.customerId))
        .where(where).orderBy(desc(finEntries.day), desc(finEntries.createdAt), desc(finEntries.id)).limit(size).offset((page - 1) * size),
      db.select({ n: sql<number>`count(*)::int` }).from(finEntries)
        .innerJoin(orders, eq(orders.id, finEntries.orderId)).innerJoin(customers, eq(customers.id, orders.customerId)).where(where),
    ]);
    return { rows, total: c?.n ?? 0 };
  },

  // ---------------------------------------------------------------- profit per operation
  /** Orders with at least one issued invoice whose operation date falls in the range (`from` included, `to` excluded). */
  async opOrders(r: { from: Date; to: Date }, o: { type?: string; q?: string; orderIds?: string[] } = {}, limit = 1000) {
    const db = await getDb();
    return db.select({
      orderId: orders.id, orderNo: orders.orderNo, type: orders.type, status: orders.status, costTotal: orders.costTotal,
      customerId: customers.id, customer: customers.fullName, accountCode: customers.accountCode, date: sql<string | Date>`${opDate}`,
    }).from(orders).innerJoin(customers, eq(customers.id, orders.customerId))
      .where(and(
        hasInvoice,
        sql`(${opDate} >= ${r.from.toISOString()}::timestamptz and ${opDate} < ${r.to.toISOString()}::timestamptz)`,
        o.type ? eq(orders.type, o.type) : undefined,
        o.q ? or(ilike(customers.fullName, like(o.q)), ilike(customers.accountCode, like(o.q)), ilike(orders.orderNo, like(o.q))) : undefined,
      )).orderBy(sql`${opDate} desc`, asc(orders.orderNo)).limit(limit);
  },
  /** The same row for given orders, whether or not they have an invoice. */
  async opOrdersByIds(orderIds: string[]) {
    if (!orderIds.length) return [];
    const db = await getDb();
    return db.select({
      orderId: orders.id, orderNo: orders.orderNo, type: orders.type, status: orders.status, costTotal: orders.costTotal,
      customerId: customers.id, customer: customers.fullName, accountCode: customers.accountCode, date: sql<string | Date | null>`${opDate}`,
    }).from(orders).innerJoin(customers, eq(customers.id, orders.customerId)).where(inArray(orders.id, orderIds));
  },
  async invoicesFor(orderIds: string[]) {
    if (!orderIds.length) return [];
    const db = await getDb();
    return db.select({ id: invoices.id, invoiceNo: invoices.invoiceNo, orderId: invoices.orderId, total: invoices.total, currency: invoices.currency, issuedAt: invoices.issuedAt, status: invoices.status })
      .from(invoices).where(and(inArray(invoices.orderId, orderIds), ne(invoices.status, 'void'), ne(invoices.status, 'draft'))).orderBy(asc(invoices.issuedAt));
  },
  /** Approved expenses tied to the orders themselves. */
  async approvedOrderCosts(orderIds: string[]) {
    if (!orderIds.length) return [];
    const db = await getDb();
    return db.select({ id: finEntries.id, entryNo: finEntries.entryNo, orderId: finEntries.orderId, costType: finEntries.costType, day: finEntries.day, description: finEntries.description, amountUsd: finEntries.amountUsd })
      .from(finEntries).where(and(inArray(finEntries.orderId, orderIds), eq(finEntries.kind, 'expense'), eq(finEntries.status, 'approved'))).orderBy(asc(finEntries.day));
  },
  /** Approved expenses of whole containers (not tied to one order): these are shared between the container's customers. */
  async approvedContainerCosts(containerIds: string[]) {
    if (!containerIds.length) return [];
    const db = await getDb();
    return db.select({ containerId: finEntries.containerId, costType: finEntries.costType, amountUsd: finEntries.amountUsd })
      .from(finEntries).where(and(inArray(finEntries.containerId, containerIds), isNull(finEntries.orderId), eq(finEntries.kind, 'expense'), eq(finEntries.status, 'approved')));
  },
  async containersOfOrders(orderIds: string[]) {
    if (!orderIds.length) return [];
    const db = await getDb();
    return db.selectDistinct({ orderId: shipments.orderId, containerId: shipments.containerId, number: containers.number }).from(shipments)
      .innerJoin(containers, eq(containers.id, shipments.containerId)).where(and(inArray(shipments.orderId, orderIds), isNotNull(shipments.containerId)));
  },
  async supplierPaid(orderIds: string[]) {
    if (!orderIds.length) return [];
    const db = await getDb();
    return db.select({ id: supplierPayments.id, orderId: supplierPayments.orderId, amount: supplierPayments.amount, currency: supplierPayments.currency, paidAt: supplierPayments.paidAt, reference: supplierPayments.reference })
      .from(supplierPayments).where(and(inArray(supplierPayments.orderId, orderIds), eq(supplierPayments.status, 'paid'))).orderBy(asc(supplierPayments.paidAt));
  },

  // ---------------------------------------------------------------- transfers
  async transferNoExists(db: Q, no: string) {
    const [r] = await db.select({ id: finTransfers.id }).from(finTransfers).where(eq(finTransfers.transferNo, no)).limit(1);
    return !!r;
  },
  async insertTransfer(db: Q, v: typeof finTransfers.$inferInsert) {
    const [r] = await db.insert(finTransfers).values(v).returning({ id: finTransfers.id, transferNo: finTransfers.transferNo });
    return r;
  },
  async transferForUpdate(tx: Tx, id: string) {
    const [r] = await tx.select().from(finTransfers).where(eq(finTransfers.id, id)).limit(1).for('update');
    return r ?? null;
  },
  async updateTransfer(tx: Tx, id: string, set: Partial<typeof finTransfers.$inferInsert>) {
    await tx.update(finTransfers).set(set).where(eq(finTransfers.id, id));
  },
  async deleteTransfer(tx: Tx, id: string) {
    await tx.delete(finTransfers).where(eq(finTransfers.id, id));
  },
  async listTransfers(f: { status?: string; q?: string } = {}, limit = 300) {
    const db = await getDb();
    return db.select({
      id: finTransfers.id, transferNo: finTransfers.transferNo, sentOn: finTransfers.sentOn, sentAmount: finTransfers.sentAmount, sentCurrency: finTransfers.sentCurrency,
      sentRate: finTransfers.sentRate, receivedOn: finTransfers.receivedOn, receivedAmount: finTransfers.receivedAmount, receivedCurrency: finTransfers.receivedCurrency,
      receivedRate: finTransfers.receivedRate, status: finTransfers.status, differenceUsd: finTransfers.differenceUsd, reference: finTransfers.reference,
      note: finTransfers.note, receiptFileId: finTransfers.receiptFileId, matchedBy: finTransfers.matchedBy,
      fromCode: fromAcc.code, fromAr: fromAcc.nameAr, fromEn: fromAcc.nameEn, toCode: toAcc.code, toAr: toAcc.nameAr, toEn: toAcc.nameEn, toCurrency: toAcc.currency,
    }).from(finTransfers)
      .innerJoin(fromAcc, eq(fromAcc.id, finTransfers.fromAccountId)).innerJoin(toAcc, eq(toAcc.id, finTransfers.toAccountId))
      .where(and(
        f.status ? eq(finTransfers.status, f.status) : undefined,
        f.q ? or(ilike(finTransfers.transferNo, like(f.q)), ilike(finTransfers.reference, like(f.q))) : undefined,
      )).orderBy(desc(finTransfers.sentOn), desc(finTransfers.createdAt)).limit(limit);
  },
  /** One page of transfers (newest first) and how many match the filter. */
  async transfersPage(f: { status?: string; q?: string }, page: number, size: number) {
    const db = await getDb();
    const where = and(
      f.status ? eq(finTransfers.status, f.status) : undefined,
      qWhere(f.q, [finTransfers.transferNo, finTransfers.reference, finTransfers.note, fromAcc.code, fromAcc.nameAr, fromAcc.nameEn, toAcc.code, toAcc.nameAr, toAcc.nameEn]),
    );
    const [rows, [c]] = await Promise.all([
      db.select({
        id: finTransfers.id, transferNo: finTransfers.transferNo, sentOn: finTransfers.sentOn, sentAmount: finTransfers.sentAmount, sentCurrency: finTransfers.sentCurrency,
        sentRate: finTransfers.sentRate, receivedOn: finTransfers.receivedOn, receivedAmount: finTransfers.receivedAmount, receivedCurrency: finTransfers.receivedCurrency,
        receivedRate: finTransfers.receivedRate, status: finTransfers.status, differenceUsd: finTransfers.differenceUsd, reference: finTransfers.reference,
        note: finTransfers.note, receiptFileId: finTransfers.receiptFileId, matchedBy: finTransfers.matchedBy,
        fromCode: fromAcc.code, fromAr: fromAcc.nameAr, fromEn: fromAcc.nameEn, toCode: toAcc.code, toAr: toAcc.nameAr, toEn: toAcc.nameEn, toCurrency: toAcc.currency,
      }).from(finTransfers)
        .innerJoin(fromAcc, eq(fromAcc.id, finTransfers.fromAccountId)).innerJoin(toAcc, eq(toAcc.id, finTransfers.toAccountId))
        .where(where).orderBy(desc(finTransfers.sentOn), desc(finTransfers.createdAt), desc(finTransfers.id)).limit(size).offset((page - 1) * size),
      db.select({ n: sql<number>`count(*)::int` }).from(finTransfers)
        .innerJoin(fromAcc, eq(fromAcc.id, finTransfers.fromAccountId)).innerJoin(toAcc, eq(toAcc.id, finTransfers.toAccountId)).where(where),
    ]);
    return { rows, total: c?.n ?? 0 };
  },
  async transferTotals() {
    const db = await getDb();
    const [r] = await db.select({
      sent: sql<number>`(count(*) filter (where ${finTransfers.status} = 'sent'))::int`,
      transitUsd: sql<string>`coalesce(sum(${finTransfers.sentAmount} * ${finTransfers.sentRate}) filter (where ${finTransfers.status} = 'sent'), 0)::text`,
      matched: sql<number>`(count(*) filter (where ${finTransfers.status} = 'matched'))::int`,
      mismatch: sql<number>`(count(*) filter (where ${finTransfers.status} = 'mismatch'))::int`,
      openMismatch: sql<number>`(count(*) filter (where ${finTransfers.status} = 'mismatch' and ${finTransfers.matchedBy} is null))::int`,
    }).from(finTransfers);
    const transit = await db.select({ currency: finTransfers.sentCurrency, amount: usd(sql`${finTransfers.sentAmount}`) }).from(finTransfers)
      .where(eq(finTransfers.status, 'sent')).groupBy(finTransfers.sentCurrency);
    return { sent: r?.sent ?? 0, transitUsd: Number(r?.transitUsd ?? 0), matched: r?.matched ?? 0, mismatch: r?.mismatch ?? 0, openMismatch: r?.openMismatch ?? 0, transit: transit.map((x) => ({ currency: x.currency, amount: Number(x.amount) })) };
  },
};
