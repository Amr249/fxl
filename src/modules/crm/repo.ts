import 'server-only';
import { and, asc, count, desc, eq, ilike, inArray, isNull, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { qWhere } from '@/lib/search-sql';
import { endOfKsaToday } from './dates';
import { STAGES, type Stage } from './i18n';

const { customers, customerNotes, orders, staffUsers, quotes, shipments, crmStages, crmEvents, staffTasks, auditLog } = schema;
type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>['transaction']>[0]>[0];

export type CrmView = 'due' | 'quotes' | 'unassigned';
/** A customer who received a quote and has not answered it. */
const hasOpenQuote = sql`exists (select 1 from ${orders} where ${orders.customerId} = ${customers.id} and ${orders.status} = 'quote_ready')`;
/** A follow-up dated today (Saudi time) or earlier. */
const isDue = () => lte(customers.followUpAt, endOfKsaToday());

export const crmRepo = {
  /**
   * `scope` is the signed-in sales employee: they only ever get their own customers.
   * The 'unassigned' view ignores it; the page offers that view to management and the sales manager only.
   */
  async list(f: { q?: string; stage?: string; view?: CrmView; ownerId?: string; scope?: string; page: number; size: number }) {
    const db = await getDb();
    const conds: SQL[] = [];
    if (f.view === 'unassigned') conds.push(isNull(customers.ownerId));
    else if (f.scope) conds.push(eq(customers.ownerId, f.scope));
    else if (f.ownerId) conds.push(eq(customers.ownerId, f.ownerId));
    if (f.q) {
      const like = `%${f.q.replace(/[%_\\]/g, (m) => '\\' + m)}%`;
      const digits = f.q.replace(/\D/g, '');
      conds.push(or(
        ilike(customers.fullName, like), ilike(customers.email, like), ilike(customers.accountCode, like), ilike(customers.companyName, like), ilike(customers.phone, like),
        ...(digits.length >= 4 ? [ilike(customers.phone, `%${digits.replace(/^0+/, '')}%`)] : []),
      )!);
    }
    if (f.stage) conds.push(eq(customers.stage, f.stage));
    if (f.view === 'due') conds.push(isDue());
    if (f.view === 'quotes') conds.push(hasOpenQuote);
    const where = conds.length ? and(...conds) : undefined;
    const orderCount = sql<number>`(select count(*)::int from ${orders} where ${orders.customerId} = ${customers.id} and ${orders.status} <> 'draft')`;
    const [rows, [{ n }]] = await Promise.all([
      db.select({
        id: customers.id, accountCode: customers.accountCode, fullName: customers.fullName, companyName: customers.companyName, phone: customers.phone,
        country: customers.country, status: customers.status, stage: customers.stage, seriousness: customers.seriousness, aiScore: customers.aiScore, followUpAt: customers.followUpAt,
        ownerId: customers.ownerId, owner: staffUsers.name, orders: orderCount,
      }).from(customers).leftJoin(staffUsers, eq(staffUsers.id, customers.ownerId)).where(where)
        .orderBy(f.view === 'due' ? asc(customers.followUpAt) : desc(customers.createdAt), asc(customers.id)).limit(f.size).offset((f.page - 1) * f.size),
      db.select({ n: count() }).from(customers).where(where),
    ]);
    return { rows, total: n };
  },
  /** Numbers shown next to the views. `unassigned` is counted across everyone, for those who may see that view. */
  async counts(scope: string | undefined, withUnassigned: boolean) {
    const db = await getDb();
    const mine = scope ? eq(customers.ownerId, scope) : undefined;
    const one = async (...c: (SQL | undefined)[]) => (await db.select({ n: count() }).from(customers).where(and(...c)))[0].n;
    const [due, quotes, unassigned] = await Promise.all([one(mine, isDue()), one(mine, hasOpenQuote), withUnassigned ? one(isNull(customers.ownerId)) : 0]);
    return { due, quotes, unassigned };
  },
  /** Follow-ups that are due, oldest first (the dashboard reminder). */
  async dueList(scope: string | undefined, limit: number) {
    const db = await getDb();
    return db.select({ id: customers.id, fullName: customers.fullName, companyName: customers.companyName, followUpAt: customers.followUpAt })
      .from(customers).where(and(scope ? eq(customers.ownerId, scope) : undefined, isDue()))
      .orderBy(asc(customers.followUpAt), asc(customers.id)).limit(limit);
  },
  /** Every quote version sent on the customer's orders, newest first. */
  async quotes(customerId: string) {
    const db = await getDb();
    return db.select({
      id: quotes.id, orderId: orders.id, orderNo: orders.orderNo, version: quotes.version, total: quotes.total, currency: quotes.currency,
      validUntil: quotes.validUntil, status: quotes.status, approval: quotes.approval, createdAt: quotes.createdAt,
    }).from(quotes).innerJoin(orders, eq(orders.id, quotes.orderId))
      .where(eq(orders.customerId, customerId)).orderBy(desc(quotes.createdAt), desc(quotes.id)).limit(200);
  },
  async shipments(customerId: string) {
    const db = await getDb();
    return db.select({
      id: shipments.id, trackingNo: shipments.trackingNo, containerNo: shipments.containerNo, stage: shipments.stage,
      orderId: orders.id, orderNo: orders.orderNo,
    }).from(shipments).innerJoin(orders, eq(orders.id, shipments.orderId))
      .where(eq(orders.customerId, customerId)).orderBy(desc(shipments.createdAt), desc(shipments.id)).limit(200);
  },
  async notes(customerId: string) {
    const db = await getDb();
    return db.select({ id: customerNotes.id, body: customerNotes.body, createdAt: customerNotes.createdAt, staff: staffUsers.name })
      .from(customerNotes).leftJoin(staffUsers, eq(staffUsers.id, customerNotes.staffId))
      .where(eq(customerNotes.customerId, customerId)).orderBy(desc(customerNotes.createdAt)).limit(100);
  },
  /** Staff who can own customers: sales and customer service, and management. */
  async owners() {
    const db = await getDb();
    return db.select({ id: staffUsers.id, name: staffUsers.name }).from(staffUsers)
      .where(and(eq(staffUsers.status, 'active'), inArray(staffUsers.role, ['support', 'admin']))).orderBy(asc(staffUsers.name));
  },
  async ownerOf(id: string) {
    const db = await getDb();
    const [c] = await db.select({ ownerId: customers.ownerId }).from(customers).where(eq(customers.id, id)).limit(1);
    return c ?? null;
  },
  /** Replaces the renamed stages: a stage missing from `rows` goes back to its built-in name. */
  async saveStages(tx: Tx, rows: { key: Stage; labelAr: string; labelEn: string }[]) {
    await tx.delete(crmStages).where(inArray(crmStages.key, [...STAGES]));
    if (rows.length) await tx.insert(crmStages).values(rows);
  },
  /** The CRM fields as they stand, to tell what a save changed. */
  async current(id: string) {
    const db = await getDb();
    const [c] = await db.select({ ownerId: customers.ownerId, stage: customers.stage, seriousness: customers.seriousness, followUpAt: customers.followUpAt })
      .from(customers).where(eq(customers.id, id)).limit(1);
    return c ?? null;
  },
  async update(tx: Tx, id: string, v: Partial<Pick<typeof customers.$inferInsert, 'stage' | 'seriousness' | 'source' | 'followUpAt' | 'ownerId'>>) {
    await tx.update(customers).set(v).where(eq(customers.id, id));
  },
  async addNote(tx: Tx, v: typeof customerNotes.$inferInsert) {
    await tx.insert(customerNotes).values(v);
  },

  // ------------------------------------------------------------ distribution (management)
  /**
   * One page of the customers of one source (`null` = nobody owns them), best AI score first, unscored last, then newest.
   * `q` searches the name, company, account code, email and phone. `total` = how many match; `all` = how many the source has.
   */
  async distribution(ownerId: string | null, f: { q?: string; page: number; size: number }) {
    const db = await getDb();
    const source = ownerId ? eq(customers.ownerId, ownerId) : isNull(customers.ownerId);
    const where = and(source, qWhere(f.q, [customers.fullName, customers.companyName, customers.accountCode, customers.email], { phone: [customers.phone] }));
    const [rows, [{ n }], [{ all }]] = await Promise.all([
      db.select({
        id: customers.id, accountCode: customers.accountCode, fullName: customers.fullName, companyName: customers.companyName,
        country: customers.country, stage: customers.stage, seriousness: customers.seriousness, aiScore: customers.aiScore, createdAt: customers.createdAt,
      }).from(customers).where(where).orderBy(sql`${customers.aiScore} desc nulls last`, desc(customers.createdAt), asc(customers.id)).limit(f.size).offset((f.page - 1) * f.size),
      db.select({ n: count() }).from(customers).where(where),
      f.q ? db.select({ all: count() }).from(customers).where(source) : Promise.resolve([{ all: -1 }]),
    ]);
    return { rows, total: n, all: all < 0 ? n : all };
  },
  /** Per owner: customers owned, and how many of them registered since `since` (the start of the month). */
  async load(since: Date) {
    const db = await getDb();
    return db.select({ ownerId: customers.ownerId, owned: count(), fresh: sql<number>`(count(*) filter (where ${customers.createdAt} >= ${since.toISOString()}::timestamptz))::int` })
      .from(customers).where(sql`${customers.ownerId} is not null`).groupBy(customers.ownerId);
  },
  /** Locks and returns the customers a bulk hand-over may touch: those of `from` (null = unowned), all of them or only `ids`. */
  async lockOwned(tx: Tx, from: string | null, ids?: string[]) {
    const rows = await tx.select({ id: customers.id }).from(customers)
      .where(and(from ? eq(customers.ownerId, from) : isNull(customers.ownerId), ids ? inArray(customers.id, ids) : undefined)).for('update');
    return rows.map((r) => r.id);
  },
  /**
   * Hands many customers to one employee with the effects of a single assignment (crmSaveAction), in a few statements:
   * the owner, an `assigned` CRM event each, their open follow-up tasks moved to the new owner, and an audit row each.
   */
  async bulkAssign(tx: Tx, ids: string[], v: { to: string; from: string | null; by: string }) {
    for (let i = 0; i < ids.length; i += 500) {
      const part = ids.slice(i, i + 500);
      await tx.update(customers).set({ ownerId: v.to }).where(inArray(customers.id, part));
      await tx.insert(crmEvents).values(part.map((customerId) => ({ customerId, staffId: v.by, kind: 'assigned', value: v.to })));
      await tx.update(staffTasks).set({ assigneeId: v.to }).where(and(inArray(staffTasks.customerId, part), eq(staffTasks.kind, 'follow_up'), ne(staffTasks.status, 'done')));
      await tx.insert(auditLog).values(part.map((entityId) => ({ actorType: 'staff', actorId: v.by, action: 'customer.crm', entity: 'customer', entityId, diff: { ownerId: v.to, from: v.from, bulk: true } })));
    }
  },
  /** Of `ids`, the customers with a follow-up date and no open follow-up task (they had no owner): each needs syncFollowUpTask. */
  async missingFollowUpTask(tx: Tx, ids: string[]) {
    const out: string[] = [];
    for (let i = 0; i < ids.length; i += 500) {
      const rows = await tx.select({ id: customers.id }).from(customers).where(and(
        inArray(customers.id, ids.slice(i, i + 500)), sql`${customers.followUpAt} is not null`,
        sql`not exists (select 1 from ${staffTasks} where ${staffTasks.customerId} = ${customers.id} and ${staffTasks.kind} = 'follow_up' and ${staffTasks.status} <> 'done')`,
      ));
      out.push(...rows.map((r) => r.id));
    }
    return out;
  },
};
