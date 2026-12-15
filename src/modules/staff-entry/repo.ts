import 'server-only';
import { and, count, desc, eq, inArray, isNull, or } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { qWhere } from '@/lib/search-sql';

const { customers, orders, staffUsers } = schema;

/** Whose customers an employee may pick: everyone's (null), or their own (plus the unowned ones for the sales manager). */
export type PickScope = { ownerId: string; unowned: boolean } | null;
/** Orders a shipment may be created for (shipments/service.ts createShipment). */
export const SHIPPABLE = ['accepted', 'processing'];

export const entryRepo = {
  /** One page of the customers this employee may pick, newest first; `q` narrows it by name, company, mobile, email or customer number. */
  async search(f: { q: string; scope: PickScope; page: number; size: number }) {
    const db = await getDb();
    const where = and(
      qWhere(f.q, [customers.fullName, customers.accountCode, customers.companyName, customers.phone, customers.email], { phone: [customers.phone] }),
      f.scope ? (f.scope.unowned ? or(eq(customers.ownerId, f.scope.ownerId), isNull(customers.ownerId)) : eq(customers.ownerId, f.scope.ownerId)) : undefined,
    );
    const [rows, [{ n }]] = await Promise.all([
      db.select({ id: customers.id, fullName: customers.fullName, accountCode: customers.accountCode, phone: customers.phone, companyName: customers.companyName, createdAt: customers.createdAt })
        .from(customers).where(where).orderBy(desc(customers.createdAt), desc(customers.id)).limit(f.size).offset((f.page - 1) * f.size),
      db.select({ n: count() }).from(customers).where(where),
    ]);
    return { rows, total: n };
  },
  async customer(id: string) {
    const db = await getDb();
    const [c] = await db.select({ id: customers.id, fullName: customers.fullName, accountCode: customers.accountCode, companyName: customers.companyName, phone: customers.phone, email: customers.email, channel: customers.otpChannel, ownerId: customers.ownerId })
      .from(customers).where(eq(customers.id, id)).limit(1);
    return c ?? null;
  },
  /** One page of the customer's orders that can take a shipment. */
  async shippable(customerId: string, page: number, size: number) {
    const db = await getDb();
    const where = and(eq(orders.customerId, customerId), inArray(orders.status, SHIPPABLE));
    const [rows, [{ n }]] = await Promise.all([
      db.select({ id: orders.id, orderNo: orders.orderNo, type: orders.type, status: orders.status, createdAt: orders.createdAt })
        .from(orders).where(where).orderBy(desc(orders.createdAt), desc(orders.id)).limit(size).offset((page - 1) * size),
      db.select({ n: count() }).from(orders).where(where),
    ]);
    return { rows, total: n };
  },
  /** The order, only when it belongs to this customer. */
  async orderOf(orderId: string, customerId: string) {
    const db = await getDb();
    const [o] = await db.select({ id: orders.id, status: orders.status }).from(orders).where(and(eq(orders.id, orderId), eq(orders.customerId, customerId))).limit(1);
    return o ?? null;
  },
  async staffName(id: string) {
    const db = await getDb();
    const [r] = await db.select({ name: staffUsers.name }).from(staffUsers).where(eq(staffUsers.id, id)).limit(1);
    return r?.name ?? null;
  },
};
