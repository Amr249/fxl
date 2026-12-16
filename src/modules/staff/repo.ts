import 'server-only';
import { and, asc, count, desc, eq, gte, inArray, or, sql, type SQL } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { qWhere } from '@/lib/search-sql';
import { RECEIPT_METHODS } from '@/modules/billing/kinds';

type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>['transaction']>[0]>[0];

export const staffRepo = {
  async findByIdentifier(id: { email?: string; phone?: string }) {
    const db = await getDb();
    const conds = [id.email ? eq(s.staffUsers.email, id.email) : undefined, id.phone ? eq(s.staffUsers.phone, id.phone) : undefined].filter(Boolean) as SQL[];
    if (!conds.length) return null;
    const [u] = await db.select().from(s.staffUsers).where(or(...conds)).limit(1);
    return u ?? null;
  },
  /** Sign-in name: the username, or the work email. */
  async findByLogin(login: string) {
    const db = await getDb();
    const [u] = await db.select().from(s.staffUsers).where(or(sql`lower(${s.staffUsers.username}) = ${login}`, sql`lower(${s.staffUsers.email}) = ${login}`)).limit(1);
    return u ?? null;
  },
  async usernameTaken(username: string, exceptId?: string) {
    const db = await getDb();
    const rows = await db.select({ id: s.staffUsers.id }).from(s.staffUsers).where(eq(s.staffUsers.username, username));
    return rows.some((r) => r.id !== exceptId);
  },
  async loginResult(id: string, v: { failedLogins: number; lockedUntil: Date | null }) {
    const db = await getDb();
    await db.update(s.staffUsers).set(v).where(eq(s.staffUsers.id, id));
  },
  async byId(id: string) {
    const db = await getDb();
    const [u] = await db.select().from(s.staffUsers).where(eq(s.staffUsers.id, id)).limit(1);
    return u ?? null;
  },
  async list() {
    const db = await getDb();
    return db.select().from(s.staffUsers).orderBy(asc(s.staffUsers.status), asc(s.staffUsers.createdAt), asc(s.staffUsers.id));
  },
  /** One page of the team table, active first. */
  /** `q` looks in the name, username, email and mobile; `roles` are the role keys whose label matched the same words. */
  async listPage(page: number, size: number, q?: string, roles: string[] = []) {
    const db = await getDb();
    const hit = qWhere(q, [s.staffUsers.name, s.staffUsers.username, s.staffUsers.email], { phone: [s.staffUsers.phone] });
    const where = hit && roles.length ? or(hit, inArray(s.staffUsers.role, roles)) : hit;
    const [rows, [{ n }]] = await Promise.all([
      db.select().from(s.staffUsers).where(where).orderBy(asc(s.staffUsers.status), asc(s.staffUsers.createdAt), asc(s.staffUsers.id)).limit(size).offset((page - 1) * size),
      db.select({ n: count() }).from(s.staffUsers).where(where),
    ]);
    return { rows, total: Number(n) };
  },
  /** Last sign-in per staff user (latest session start). */
  async lastSeen() {
    const db = await getDb();
    const rows = await db.select({ staffId: s.staffSessions.staffId, at: sql<Date>`max(${s.staffSessions.lastSeenAt})` })
      .from(s.staffSessions).groupBy(s.staffSessions.staffId);
    return new Map(rows.map((r) => [r.staffId, r.at ? new Date(r.at) : null]));
  },
  async emailOrPhoneTaken(email: string | null, phone: string | null, exceptId?: string) {
    if (!email && !phone) return [];
    const db = await getDb();
    const conds = [email ? eq(s.staffUsers.email, email) : undefined, phone ? eq(s.staffUsers.phone, phone) : undefined].filter(Boolean) as SQL[];
    const rows = await db.select({ id: s.staffUsers.id, email: s.staffUsers.email, phone: s.staffUsers.phone }).from(s.staffUsers).where(or(...conds));
    return rows.filter((r) => r.id !== exceptId).map((r) => (email && r.email === email ? 'email' : 'phone'));
  },
  async insert(tx: Tx, v: typeof s.staffUsers.$inferInsert) {
    const [u] = await tx.insert(s.staffUsers).values(v).returning();
    return u;
  },
  async update(tx: Tx, id: string, v: Partial<Pick<typeof s.staffUsers.$inferInsert, 'name' | 'email' | 'phone' | 'role' | 'status' | 'username' | 'passwordHash' | 'failedLogins' | 'lockedUntil' | 'teamLead' | 'commissionRate'>>) {
    await tx.update(s.staffUsers).set(v).where(eq(s.staffUsers.id, id));
  },
  /** The staff member's signed-in devices, latest first. */
  async activeSessions(staffId: string) {
    const db = await getDb();
    return db.select({ id: s.staffSessions.id, tokenHash: s.staffSessions.tokenHash, userAgent: s.staffSessions.userAgent, ip: s.staffSessions.ip, createdAt: s.staffSessions.createdAt, lastSeenAt: s.staffSessions.lastSeenAt })
      .from(s.staffSessions)
      .where(and(eq(s.staffSessions.staffId, staffId), sql`${s.staffSessions.revokedAt} is null`, sql`${s.staffSessions.expiresAt} > now()`))
      .orderBy(sql`${s.staffSessions.lastSeenAt} desc`);
  },
  /** Signs one device out (only the staff member's own); `keepHash`: never this device. */
  async revokeSession(staffId: string, id: string | null, keepHash: string) {
    const db = await getDb();
    const r = await db.update(s.staffSessions).set({ revokedAt: new Date() })
      .where(and(eq(s.staffSessions.staffId, staffId), id ? eq(s.staffSessions.id, id) : undefined, sql`${s.staffSessions.revokedAt} is null`, sql`${s.staffSessions.tokenHash} <> ${keepHash}`))
      .returning({ id: s.staffSessions.id });
    return r.length;
  },
  async revokeSessions(tx: Tx, staffId: string) {
    await tx.update(s.staffSessions).set({ revokedAt: new Date() }).where(and(eq(s.staffSessions.staffId, staffId), sql`${s.staffSessions.revokedAt} is null`));
  },

  // ---- audit log
  /** `entities`: the records of one section of the activity log. `actions`: actions whose sentence holds the typed words. */
  async audit(f: { q?: string; actions?: string[]; entity?: string; entities?: string[]; actor?: string; from?: Date; page: number; size: number }) {
    const db = await getDb();
    const conds: SQL[] = [];
    if (f.entity) conds.push(eq(s.auditLog.entity, f.entity));
    if (f.entities) conds.push(inArray(s.auditLog.entity, f.entities));
    if (f.from) conds.push(gte(s.auditLog.createdAt, f.from));
    if (f.actor === 'system' || f.actor === 'customer') conds.push(eq(s.auditLog.actorType, f.actor));
    else if (f.actor) conds.push(and(eq(s.auditLog.actorType, 'staff'), eq(s.auditLog.actorId, f.actor))!);
    const hit = qWhere(f.q, [s.auditLog.action, s.auditLog.entityId, sql`coalesce(${s.auditLog.diff}::text, '')`, s.staffUsers.name, s.customers.fullName]);
    if (hit) {
      // the row holds an id only: the typed name or number is looked up in the records people search for
      const named = [
        sql`select id::text from ${s.customers} where ${qWhere(f.q, [s.customers.fullName, s.customers.accountCode], { phone: [s.customers.phone] })}`,
        sql`select id::text from ${s.staffUsers} where ${qWhere(f.q, [s.staffUsers.name])}`,
        sql`select ${s.orders.id}::text from ${s.orders} join ${s.customers} on ${s.customers.id} = ${s.orders.customerId} where ${qWhere(f.q, [s.orders.orderNo, s.customers.fullName])}`,
        sql`select id::text from ${s.invoices} where ${qWhere(f.q, [s.invoices.invoiceNo])}`,
        sql`select id::text from ${s.staffTasks} where ${qWhere(f.q, [s.staffTasks.title])}`,
      ];
      conds.push(or(hit, f.actions?.length ? inArray(s.auditLog.action, f.actions) : undefined, sql`${s.auditLog.entityId} in (${sql.join(named, sql` union all `)})`)!);
    }
    const where = conds.length ? and(...conds) : undefined;
    const [rows, [{ n }]] = await Promise.all([
      db.select({
        id: s.auditLog.id, actorType: s.auditLog.actorType, actorId: s.auditLog.actorId, action: s.auditLog.action, entity: s.auditLog.entity,
        entityId: s.auditLog.entityId, diff: s.auditLog.diff, createdAt: s.auditLog.createdAt, staffName: s.staffUsers.name, customerName: s.customers.fullName,
      }).from(s.auditLog)
        .leftJoin(s.staffUsers, and(eq(s.auditLog.actorType, 'staff'), eq(s.staffUsers.id, s.auditLog.actorId)))
        .leftJoin(s.customers, and(eq(s.auditLog.actorType, 'customer'), eq(s.customers.id, s.auditLog.actorId)))
        .where(where).orderBy(desc(s.auditLog.createdAt), desc(s.auditLog.id)).limit(f.size).offset((f.page - 1) * f.size),
      db.select({ n: count() }).from(s.auditLog)
        .leftJoin(s.staffUsers, and(eq(s.auditLog.actorType, 'staff'), eq(s.staffUsers.id, s.auditLog.actorId)))
        .leftJoin(s.customers, and(eq(s.auditLog.actorType, 'customer'), eq(s.customers.id, s.auditLog.actorId)))
        .where(where),
    ]);
    return { rows, total: n };
  },
  async auditEntities() {
    const db = await getDb();
    const rows = await db.selectDistinct({ entity: s.auditLog.entity }).from(s.auditLog).orderBy(asc(s.auditLog.entity));
    return rows.map((r) => r.entity);
  },

  // ---- dashboard queues (oldest first)
  /** `salesId` is the signed-in sales employee: their order queues cover their own customers only. */
  async dashboard(salesId?: string) {
    const db = await getDb();
    const own = salesId ? eq(s.customers.ownerId, salesId) : undefined;
    const mine = salesId ? sql`and c.owner_id = ${salesId}::uuid` : sql``;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const orderCols = { id: s.orders.id, orderNo: s.orders.orderNo, type: s.orders.type, status: s.orders.status, submittedAt: s.orders.submittedAt, updatedAt: s.orders.updatedAt, customer: s.customers.fullName, company: s.customers.companyName };
    const orderQueue = (status: string) => db.select(orderCols).from(s.orders).innerJoin(s.customers, eq(s.customers.id, s.orders.customerId))
      .where(and(eq(s.orders.status, status), own)).orderBy(asc(sql`coalesce(${s.orders.submittedAt}, ${s.orders.createdAt})`)).limit(5);

    const [awaiting, needsAction, payments, tickets, newOrders, newCustomers, stats] = await Promise.all([
      orderQueue('awaiting_pricing'),
      orderQueue('needs_action'),
      db.select({ id: s.payments.id, amount: s.payments.amount, currency: s.payments.currency, createdAt: s.payments.createdAt, invoiceNo: s.invoices.invoiceNo, customer: s.customers.fullName })
        .from(s.payments).innerJoin(s.invoices, eq(s.invoices.id, s.payments.invoiceId)).innerJoin(s.customers, eq(s.customers.id, s.payments.customerId))
        .where(and(inArray(s.payments.method, [...RECEIPT_METHODS]), eq(s.payments.status, 'pending'))).orderBy(asc(s.payments.createdAt)).limit(5),
      db.select({ id: s.tickets.id, ticketNo: s.tickets.ticketNo, subject: s.tickets.subject, lastMessageAt: s.tickets.lastMessageAt, customer: s.customers.fullName })
        .from(s.tickets).innerJoin(s.customers, eq(s.customers.id, s.tickets.customerId))
        .where(eq(s.tickets.status, 'open')).orderBy(asc(s.tickets.lastMessageAt)).limit(5),
      db.select(orderCols).from(s.orders).innerJoin(s.customers, eq(s.customers.id, s.orders.customerId))
        .where(and(gte(s.orders.submittedAt, today), own)).orderBy(desc(s.orders.submittedAt)).limit(10),
      db.select({ id: s.customers.id, fullName: s.customers.fullName, accountCode: s.customers.accountCode, companyName: s.customers.companyName, country: s.customers.country, createdAt: s.customers.createdAt })
        .from(s.customers).where(gte(s.customers.createdAt, today)).orderBy(desc(s.customers.createdAt)).limit(10),
      db.execute(sql`
        select
          (select count(*)::int from orders o join customers c on c.id = o.customer_id where o.status = 'awaiting_pricing' ${mine}) as "awaitingPricing",
          (select count(*)::int from orders o join customers c on c.id = o.customer_id where o.status = 'needs_action' ${mine}) as "needsAction",
          (select count(*)::int from payments where method in ('bank_transfer','wechat','alipay') and status = 'pending') as "paymentsToReview",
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
