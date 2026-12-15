import 'server-only';
import { and, eq, or } from 'drizzle-orm';
import { getDb, schema } from '@/db';

const { customers, orders, orderStatusHistory } = schema;
type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>['transaction']>[0]>[0];

export const leadsRepo = {
  /** A customer who already has this phone or email. */
  async duplicate(phone: string, email: string | null) {
    const db = await getDb();
    const [c] = await db.select({ id: customers.id, ownerId: customers.ownerId, fullName: customers.fullName, accountCode: customers.accountCode }).from(customers)
      .where(email ? or(eq(customers.phone, phone), eq(customers.email, email)) : eq(customers.phone, phone)).limit(1);
    return c ?? null;
  },
  async insert(tx: Tx, v: typeof customers.$inferInsert) {
    const [c] = await tx.insert(customers).values(v).returning({ id: customers.id });
    return c.id;
  },
  /** What the "new order" page needs to know about the customer. */
  async customer(id: string) {
    const db = await getDb();
    const [c] = await db.select({ id: customers.id, fullName: customers.fullName, accountCode: customers.accountCode, companyName: customers.companyName, ownerId: customers.ownerId, country: customers.country })
      .from(customers).where(eq(customers.id, id)).limit(1);
    return c ?? null;
  },
  async order(tx: Tx, id: string, customerId: string) {
    const [o] = await tx.select({ id: orders.id, orderNo: orders.orderNo, type: orders.type, status: orders.status, createdByStaffId: orders.createdByStaffId })
      .from(orders).where(and(eq(orders.id, id), eq(orders.customerId, customerId))).limit(1);
    return o ?? null;
  },
  /** Marks the order as entered by an employee: on the order row and on the history rows written while it was created. */
  async markStaffEntry(tx: Tx, id: string, staffId: string, prohibitedAck: boolean, note: string) {
    await tx.update(orders).set({ createdByStaffId: staffId, prohibitedAck }).where(eq(orders.id, id));
    await tx.update(orderStatusHistory).set({ actor: 'staff', actorId: staffId }).where(eq(orderStatusHistory.orderId, id));
    await tx.update(orderStatusHistory).set({ note }).where(and(eq(orderStatusHistory.orderId, id), eq(orderStatusHistory.toStatus, 'awaiting_pricing')));
  },
};
