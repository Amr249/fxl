import 'server-only';
import { and, asc, count, desc, eq, ilike, ne, or, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb, schema as s } from '@/db';

const dest = alias(s.cities, 'dest');
const origin = alias(s.cities, 'origin');

const listCols = {
  id: s.shipments.id, trackingNo: s.shipments.trackingNo, stage: s.shipments.stage, eta: s.shipments.eta, mode: s.shipments.mode,
  orderMode: s.shippingDetails.mode, containerNo: s.shipments.containerNo, createdAt: s.shipments.createdAt,
  orderId: s.orders.id, orderNo: s.orders.orderNo,
  originAr: origin.nameAr, originEn: origin.nameEn, destAr: dest.nameAr, destEn: dest.nameEn, destCountry: s.shippingDetails.destCountry,
};

export type ShipmentListRow = Awaited<ReturnType<typeof shipmentsRepo.customerList>>[number];
export type ShipmentView = NonNullable<Awaited<ReturnType<typeof shipmentsRepo.detail>>>;

function base() {
  return (db: Awaited<ReturnType<typeof getDb>>) => db.select(listCols).from(s.shipments)
    .innerJoin(s.orders, eq(s.orders.id, s.shipments.orderId))
    .leftJoin(s.shippingDetails, eq(s.shippingDetails.orderId, s.orders.id))
    .leftJoin(origin, eq(origin.id, s.shippingDetails.cnCityId))
    .leftJoin(dest, eq(dest.id, s.shippingDetails.destCityId));
}

export const shipmentsRepo = {
  async customerList(customerId: string, filter: 'active' | 'delivered' | 'all') {
    const db = await getDb();
    const conds: SQL[] = [eq(s.orders.customerId, customerId)];
    if (filter === 'active') conds.push(ne(s.shipments.stage, 'delivered'));
    if (filter === 'delivered') conds.push(eq(s.shipments.stage, 'delivered'));
    return base()(db).where(and(...conds)).orderBy(desc(s.shipments.createdAt)).limit(200);
  },

  async customerCounts(customerId: string) {
    const db = await getDb();
    const rows = await db.select({ stage: s.shipments.stage, n: count() }).from(s.shipments)
      .innerJoin(s.orders, eq(s.orders.id, s.shipments.orderId)).where(eq(s.orders.customerId, customerId)).groupBy(s.shipments.stage);
    const delivered = rows.find((r) => r.stage === 'delivered')?.n ?? 0;
    const all = rows.reduce((a, r) => a + r.n, 0);
    return { all, delivered, active: all - delivered };
  },

  /** One shipment with route and events. customerId = null for staff. */
  async detail(id: number, customerId: string | null) {
    const db = await getDb();
    const [r] = await db.select({
      shipment: s.shipments, orderId: s.orders.id, orderNo: s.orders.orderNo, orderStatus: s.orders.status, orderType: s.orders.type, customerId: s.orders.customerId,
      orderMode: s.shippingDetails.mode, originAr: origin.nameAr, originEn: origin.nameEn, destAr: dest.nameAr, destEn: dest.nameEn, destCountry: s.shippingDetails.destCountry,
      customerName: s.customers.fullName, accountCode: s.customers.accountCode,
    })
      .from(s.shipments)
      .innerJoin(s.orders, eq(s.orders.id, s.shipments.orderId))
      .innerJoin(s.customers, eq(s.customers.id, s.orders.customerId))
      .leftJoin(s.shippingDetails, eq(s.shippingDetails.orderId, s.orders.id))
      .leftJoin(origin, eq(origin.id, s.shippingDetails.cnCityId))
      .leftJoin(dest, eq(dest.id, s.shippingDetails.destCityId))
      .where(customerId ? and(eq(s.shipments.id, id), eq(s.orders.customerId, customerId)) : eq(s.shipments.id, id))
      .limit(1);
    if (!r) return null;
    const events = await db.select().from(s.shipmentEvents).where(eq(s.shipmentEvents.shipmentId, id)).orderBy(desc(s.shipmentEvents.occurredAt), desc(s.shipmentEvents.id));
    return { ...r, events };
  },

  async forOrder(orderId: string) {
    const db = await getDb();
    return db.select().from(s.shipments).where(eq(s.shipments.orderId, orderId)).orderBy(asc(s.shipments.createdAt));
  },

  async staffList(f: { stage?: string; q?: string; page: number; perPage: number }) {
    const db = await getDb();
    const conds: SQL[] = [];
    if (f.stage) conds.push(eq(s.shipments.stage, f.stage));
    if (f.q) {
      const like = `%${f.q.replace(/[%_\\]/g, (m) => '\\' + m)}%`;
      conds.push(or(ilike(s.shipments.trackingNo, like), ilike(s.shipments.containerNo, like), ilike(s.shipments.blNo, like), ilike(s.orders.orderNo, like), ilike(s.customers.fullName, like))!);
    }
    const where = conds.length ? and(...conds) : undefined;
    const [rows, [{ n }]] = await Promise.all([
      db.select({ ...listCols, customerName: s.customers.fullName, accountCode: s.customers.accountCode }).from(s.shipments)
        .innerJoin(s.orders, eq(s.orders.id, s.shipments.orderId))
        .innerJoin(s.customers, eq(s.customers.id, s.orders.customerId))
        .leftJoin(s.shippingDetails, eq(s.shippingDetails.orderId, s.orders.id))
        .leftJoin(origin, eq(origin.id, s.shippingDetails.cnCityId))
        .leftJoin(dest, eq(dest.id, s.shippingDetails.destCityId))
        .where(where).orderBy(desc(s.shipments.createdAt)).limit(f.perPage).offset((f.page - 1) * f.perPage),
      db.select({ n: count() }).from(s.shipments)
        .innerJoin(s.orders, eq(s.orders.id, s.shipments.orderId))
        .innerJoin(s.customers, eq(s.customers.id, s.orders.customerId)).where(where),
    ]);
    return { rows, total: n };
  },

  async stageCounts() {
    const db = await getDb();
    return db.select({ stage: s.shipments.stage, n: count() }).from(s.shipments).groupBy(s.shipments.stage);
  },

  async trackingNoExists(no: string) {
    const db = await getDb();
    const [r] = await db.select({ n: count() }).from(s.shipments).where(eq(s.shipments.trackingNo, no));
    return r.n > 0;
  },
};
