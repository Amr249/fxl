import 'server-only';
import { and, asc, eq, gte, inArray, isNotNull, lt, ne, notInArray, sql, type SQL } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import type { Range } from './period';

type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>['transaction']>[0]>[0];
const { customers, crmEvents, invoices, orders, quotes, staffUsers } = s;

// Dates go in as text with a cast, so a computed expression compares the same way on every driver.
const within = (expr: SQL, r: Range) => sql`(${expr} >= ${r.from.toISOString()}::timestamptz and ${expr} < ${r.to.toISOString()}::timestamptz)`;

// When the customer became the owner's: the first time they were assigned to the owner or created by them.
const becameMine = sql`coalesce((
  select min(${crmEvents.createdAt}) from ${crmEvents}
  where ${crmEvents.customerId} = ${customers.id}
    and ((${crmEvents.kind} = 'assigned' and ${crmEvents.value} = ${customers.ownerId}::text) or (${crmEvents.kind} = 'created' and ${crmEvents.staffId} = ${customers.ownerId}))
), ${customers.createdAt})`;

// When the order was completed: its last move to "completed" (moveOrder writes the history row).
const completedAt = sql`coalesce((
  select max(h.created_at) from order_status_history h where h.order_id = ${orders.id} and h.to_status = 'completed'
), ${orders.updatedAt})`;

/** Every query takes the staff ids it is for and groups by employee: the team table costs the same as one person. */
export const perfRepo = {
  /** Active sales and customer-service employees. */
  async salesStaff() {
    const db = await getDb();
    return db.select({ id: staffUsers.id, name: staffUsers.name, commissionRate: staffUsers.commissionRate }).from(staffUsers)
      .where(and(eq(staffUsers.role, 'support'), eq(staffUsers.status, 'active'))).orderBy(asc(staffUsers.name));
  },
  async newCustomers(r: Range, ids: string[]) {
    const db = await getDb();
    return db.select({ staffId: customers.ownerId, n: sql<number>`count(*)::int` }).from(customers)
      .where(and(inArray(customers.ownerId, ids), within(becameMine, r))).groupBy(customers.ownerId);
  },
  /** Replied, follow-ups and serious customers, from the CRM event log. */
  async events(r: Range, ids: string[]) {
    const db = await getDb();
    return db.select({
      staffId: crmEvents.staffId,
      replied: sql<number>`(count(distinct ${crmEvents.customerId}) filter (where ${crmEvents.kind} = 'stage' and ${crmEvents.value} = 'replied'))::int`,
      followUps: sql<number>`(count(*) filter (where ${crmEvents.kind} = 'follow_up'))::int`,
      serious: sql<number>`(count(distinct ${crmEvents.customerId}) filter (where ${crmEvents.kind} = 'serious'))::int`,
    }).from(crmEvents)
      .where(and(inArray(crmEvents.staffId, ids), inArray(crmEvents.kind, ['stage', 'follow_up', 'serious']), gte(crmEvents.createdAt, r.from), lt(crmEvents.createdAt, r.to)))
      .groupBy(crmEvents.staffId);
  },
  /** Quotes that reached the customer: not waiting for a discount approval and not refused by management. */
  async quotesSent(r: Range, ids: string[]) {
    const db = await getDb();
    return db.select({ staffId: quotes.sentBy, n: sql<number>`count(*)::int` }).from(quotes)
      .where(and(inArray(quotes.sentBy, ids), ne(quotes.status, 'pending'), notInArray(quotes.approval, ['pending', 'rejected']), gte(quotes.createdAt, r.from), lt(quotes.createdAt, r.to)))
      .groupBy(quotes.sentBy);
  },
  /** Accepted quotes of the employee's customers, per currency. */
  async confirmed(r: Range, ids: string[]) {
    const db = await getDb();
    return db.select({ staffId: customers.ownerId, currency: quotes.currency, n: sql<number>`count(*)::int`, total: sql<string>`sum(${quotes.total})` }).from(quotes)
      .innerJoin(orders, eq(orders.id, quotes.orderId)).innerJoin(customers, eq(customers.id, orders.customerId))
      .where(and(inArray(customers.ownerId, ids), eq(quotes.status, 'accepted'), gte(quotes.respondedAt, r.from), lt(quotes.respondedAt, r.to)))
      .groupBy(customers.ownerId, quotes.currency);
  },
  /** Completed orders of the employees' customers, with the invoice issued from the accepted quote. */
  async completedOrders(r: Range, ids: string[]) {
    const db = await getDb();
    return db.select({
      orderId: orders.id, orderNo: orders.orderNo, costTotal: orders.costTotal, customer: customers.fullName, ownerId: customers.ownerId,
      completedAt: sql<string | Date>`${completedAt}`, invoiceTotal: invoices.total, currency: invoices.currency, invoiceStatus: invoices.status,
    }).from(orders)
      .innerJoin(customers, eq(customers.id, orders.customerId))
      .leftJoin(invoices, and(eq(invoices.orderId, orders.id), isNotNull(invoices.quoteId), ne(invoices.status, 'void'), ne(invoices.status, 'draft')))
      .where(and(eq(orders.status, 'completed'), inArray(customers.ownerId, ids), within(completedAt, r)))
      .orderBy(sql`${completedAt} desc`, asc(orders.orderNo));
  },

  // ---- direct costs
  async orderCost(orderId: string) {
    const db = await getDb();
    const [o] = await db.select({ id: orders.id, costTotal: orders.costTotal }).from(orders).where(eq(orders.id, orderId)).limit(1);
    return o ?? null;
  },
  async setCost(tx: Tx, orderId: string, costTotal: string | null) {
    await tx.update(orders).set({ costTotal }).where(eq(orders.id, orderId));
  },
};
