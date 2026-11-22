import 'server-only';
import { and, asc, count, desc, eq, gte, or, sql, type SQL } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';

type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>['transaction']>[0]>[0];

export const staffRepo = {
  async findByIdentifier(id: { email?: string; phone?: string }) {
    const db = await getDb();
    const conds = [id.email ? eq(s.staffUsers.email, id.email) : undefined, id.phone ? eq(s.staffUsers.phone, id.phone) : undefined].filter(Boolean) as SQL[];
    if (!conds.length) return null;
    const [u] = await db.select().from(s.staffUsers).where(or(...conds)).limit(1);
    return u ?? null;
  },
  async byId(id: string) {
    const db = await getDb();
    const [u] = await db.select().from(s.staffUsers).where(eq(s.staffUsers.id, id)).limit(1);
    return u ?? null;
  },
  async list() {
    const db = await getDb();
    return db.select().from(s.staffUsers).orderBy(asc(s.staffUsers.status), asc(s.staffUsers.createdAt));
  },
  /** Last sign-in per staff user (latest session start). */
  async lastSeen() {
    const db = await getDb();
    const rows = await db.select({ staffId: s.staffSessions.staffId, at: sql<Date>`max(${s.staffSessions.lastSeenAt})` })
      .from(s.staffSessions).groupBy(s.staffSessions.staffId);
    return new Map(rows.map((r) => [r.staffId, r.at ? new Date(r.at) : null]));
  },
  async emailOrPhoneTaken(email: string, phone: string | null, exceptId?: string) {
    const db = await getDb();
    const conds = [eq(s.staffUsers.email, email), phone ? eq(s.staffUsers.phone, phone) : undefined].filter(Boolean) as SQL[];
    const rows = await db.select({ id: s.staffUsers.id, email: s.staffUsers.email, phone: s.staffUsers.phone }).from(s.staffUsers).where(or(...conds));
    return rows.filter((r) => r.id !== exceptId).map((r) => (r.email === email ? 'email' : 'phone'));
  },
  async insert(tx: Tx, v: typeof s.staffUsers.$inferInsert) {
    const [u] = await tx.insert(s.staffUsers).values(v).returning();
    return u;
  },
  async update(tx: Tx, id: string, v: Partial<Pick<typeof s.staffUsers.$inferInsert, 'role' | 'status'>>) {
    await tx.update(s.staffUsers).set(v).where(eq(s.staffUsers.id, id));
  },
  async revokeSessions(tx: Tx, staffId: string) {
    await tx.update(s.staffSessions).set({ revokedAt: new Date() }).where(and(eq(s.staffSessions.staffId, staffId), sql`${s.staffSessions.revokedAt} is null`));
  },

  // ---- audit log
  async audit(f: { entity?: string; actor?: string; page: number; size: number }) {
    const db = await getDb();
    const conds: SQL[] = [];
    if (f.entity) conds.push(eq(s.auditLog.entity, f.entity));
    if (f.actor === 'system' || f.actor === 'customer') conds.push(eq(s.auditLog.actorType, f.actor));
    else if (f.actor) conds.push(and(eq(s.auditLog.actorType, 'staff'), eq(s.auditLog.actorId, f.actor))!);
    const where = conds.length ? and(...conds) : undefined;
    const [rows, [{ n }]] = await Promise.all([
      db.select({
        id: s.auditLog.id, actorType: s.auditLog.actorType, actorId: s.auditLog.actorId, action: s.auditLog.action, entity: s.auditLog.entity,
        entityId: s.auditLog.entityId, diff: s.auditLog.diff, createdAt: s.auditLog.createdAt, staffName: s.staffUsers.name, customerName: s.customers.fullName,
      }).from(s.auditLog)
        .leftJoin(s.staffUsers, and(eq(s.auditLog.actorType, 'staff'), eq(s.staffUsers.id, s.auditLog.actorId)))
        .leftJoin(s.customers, and(eq(s.auditLog.actorType, 'customer'), eq(s.customers.id, s.auditLog.actorId)))
        .where(where).orderBy(desc(s.auditLog.createdAt), desc(s.auditLog.id)).limit(f.size).offset((f.page - 1) * f.size),
      db.select({ n: count() }).from(s.auditLog).where(where),
    ]);
    return { rows, total: n };
  },
  async auditEntities() {
    const db = await getDb();
    const rows = await db.selectDistinct({ entity: s.auditLog.entity }).from(s.auditLog).orderBy(asc(s.auditLog.entity));
    return rows.map((r) => r.entity);
  },

  // ---- dashboard queues (oldest first)
  async dashboard() {
    const db = await getDb();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const orderCols = { id: s.orders.id, orderNo: s.orders.orderNo, type: s.orders.type, status: s.orders.status, submittedAt: s.orders.submittedAt, updatedAt: s.orders.updatedAt, customer: s.customers.fullName, company: s.customers.companyName };
    const orderQueue = (status: string) => db.select(orderCols).from(s.orders).innerJoin(s.customers, eq(s.customers.id, s.orders.customerId))
      .where(eq(s.orders.status, status)).orderBy(asc(sql`coalesce(${s.orders.submittedAt}, ${s.orders.createdAt})`)).limit(5);

    const [awaiting, needsAction, payments, tickets, newOrders, newCustomers, stats] = await Promise.all([
      orderQueue('awaiting_pricing'),
      orderQueue('needs_action'),
      db.select({ id: s.payments.id, amount: s.payments.amount, currency: s.payments.currency, createdAt: s.payments.createdAt, invoiceNo: s.invoices.invoiceNo, customer: s.customers.fullName })
        .from(s.payments).innerJoin(s.invoices, eq(s.invoices.id, s.payments.invoiceId)).innerJoin(s.customers, eq(s.customers.id, s.payments.customerId))
        .where(and(eq(s.payments.method, 'bank_transfer'), eq(s.payments.status, 'pending'))).orderBy(asc(s.payments.createdAt)).limit(5),
      db.select({ id: s.tickets.id, ticketNo: s.tickets.ticketNo, subject: s.tickets.subject, lastMessageAt: s.tickets.lastMessageAt, customer: s.customers.fullName })
        .from(s.tickets).innerJoin(s.customers, eq(s.customers.id, s.tickets.customerId))
        .where(eq(s.tickets.status, 'open')).orderBy(asc(s.tickets.lastMessageAt)).limit(5),
      db.select(orderCols).from(s.orders).innerJoin(s.customers, eq(s.customers.id, s.orders.customerId))
        .where(gte(s.orders.submittedAt, today)).orderBy(desc(s.orders.submittedAt)).limit(10),
      db.select({ id: s.customers.id, fullName: s.customers.fullName, accountCode: s.customers.accountCode, companyName: s.customers.companyName, country: s.customers.country, createdAt: s.customers.createdAt })
        .from(s.customers).where(gte(s.customers.createdAt, today)).orderBy(desc(s.customers.createdAt)).limit(10),
      db.execute(sql`
        select
          (select count(*)::int from orders where status = 'awaiting_pricing') as "awaitingPricing",
          (select count(*)::int from orders where status = 'needs_action') as "needsAction",
          (select count(*)::int from payments where method = 'bank_transfer' and status = 'pending') as "paymentsToReview",
          (select count(*)::int from tickets where status = 'open') as "openTickets",
          (select count(*)::int from shipments where stage <> 'delivered') as "inTransit"
      `),
    ]);
    return {
      awaiting, needsAction, payments, tickets, newOrders, newCustomers,
      stats: stats.rows[0] as { awaitingPricing: number; needsAction: number; paymentsToReview: number; openTickets: number; inTransit: number },
    };
  },
};
