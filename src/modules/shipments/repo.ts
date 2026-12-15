import 'server-only';
import { and, asc, count, desc, eq, ilike, isNotNull, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb, schema as s } from '@/db';
import { qWhere } from '@/lib/search-sql';

const dest = alias(s.cities, 'dest');
const origin = alias(s.cities, 'origin');

const listCols = {
  id: s.shipments.id, trackingNo: s.shipments.trackingNo, stage: s.shipments.stage, eta: s.shipments.eta, mode: s.shipments.mode,
  orderMode: s.shippingDetails.mode, containerNo: s.shipments.containerNo, createdAt: s.shipments.createdAt,
  orderId: s.orders.id, orderNo: s.orders.orderNo, byStaff: sql<boolean>`${s.orders.createdByStaffId} is not null`,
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

/** The customer's own shipments in one tab; `q` = tracking, container, B/L, order no. or a city of the route. */
function customerWhere(customerId: string, filter: 'active' | 'delivered' | 'all', q?: string) {
  return and(
    eq(s.orders.customerId, customerId),
    filter === 'active' ? ne(s.shipments.stage, 'delivered') : filter === 'delivered' ? eq(s.shipments.stage, 'delivered') : undefined,
    qWhere(q, [s.shipments.trackingNo, s.shipments.containerNo, s.shipments.blNo, s.orders.orderNo, origin.nameAr, origin.nameEn, dest.nameAr, dest.nameEn]),
  );
}

export const shipmentsRepo = {
  /** One page of the customer's shipments (the tab counts of customerCounts give the total). */
  async customerList(customerId: string, filter: 'active' | 'delivered' | 'all', page = 1, size = 200, q?: string) {
    const db = await getDb();
    return base()(db).where(customerWhere(customerId, filter, q)).orderBy(desc(s.shipments.createdAt), desc(s.shipments.id)).limit(size).offset((page - 1) * size);
  },
  /** How many of the customer's shipments in the tab match the search box. */
  async customerFound(customerId: string, filter: 'active' | 'delivered' | 'all', q: string) {
    const db = await getDb();
    const [r] = await db.select({ n: count() }).from(s.shipments)
      .innerJoin(s.orders, eq(s.orders.id, s.shipments.orderId))
      .leftJoin(s.shippingDetails, eq(s.shippingDetails.orderId, s.orders.id))
      .leftJoin(origin, eq(origin.id, s.shippingDetails.cnCityId))
      .leftJoin(dest, eq(dest.id, s.shippingDetails.destCityId))
      .where(customerWhere(customerId, filter, q));
    return r?.n ?? 0;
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
      customerName: s.customers.fullName, accountCode: s.customers.accountCode, orderByStaff: s.orders.createdByStaffId, createdBy: s.staffUsers.name,
      email: s.customers.email, phone: s.customers.phone, channel: s.customers.otpChannel,
    })
      .from(s.shipments)
      .innerJoin(s.orders, eq(s.orders.id, s.shipments.orderId))
      .innerJoin(s.customers, eq(s.customers.id, s.orders.customerId))
      .leftJoin(s.staffUsers, eq(s.staffUsers.id, s.shipments.createdByStaffId))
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

  /** `source`: shipments of orders the customer placed in the portal, or of orders FXL staff entered. `ownerId`: a sales employee's own customers. */
  async staffList(f: { stage?: string; q?: string; source?: 'portal' | 'staff'; ownerId?: string | null; page: number; perPage: number }) {
    const db = await getDb();
    const conds: SQL[] = [];
    if (f.stage) conds.push(eq(s.shipments.stage, f.stage));
    if (f.source) conds.push(f.source === 'staff' ? isNotNull(s.orders.createdByStaffId) : isNull(s.orders.createdByStaffId));
    if (f.ownerId) conds.push(eq(s.customers.ownerId, f.ownerId));
    // the search box: tracking, container, B/L, order no., customer name / account code / company / mobile
    const hit = qWhere(f.q, [s.shipments.trackingNo, s.shipments.containerNo, s.shipments.blNo, s.orders.orderNo, s.customers.fullName, s.customers.accountCode, s.customers.companyName], { phone: [s.customers.phone] });
    if (hit) conds.push(hit);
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
