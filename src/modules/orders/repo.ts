import { DEST_COUNTRIES } from '@/lib/countries';
import 'server-only';
import { and, asc, count, desc, eq, ilike, inArray, notInArray, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb, schema } from '@/db';
import { qWhere } from '@/lib/search-sql';

const {
  orders, shippingDetails, orderStatusHistory, cities, ports, shipments, addresses, orderContainers, orderSuppliers,
  customsDetails, purchaseDetails, purchaseItems, transportDetails, packingLists, packingCartons, packingItems,
} = schema;
const dest = alias(cities, 'dest');
const origin = alias(cities, 'origin');
const pDest = alias(cities, 'p_dest');
const tFrom = alias(cities, 't_from');
const tTo = alias(cities, 't_to');
const cPort = alias(ports, 'c_port');

export type ListFilter = { type?: string; statuses?: string[]; q?: string };

/** Row for the orders tables: the destination comes from whichever detail table the order type uses. */
const listCols = {
  id: orders.id, orderNo: orders.orderNo, type: orders.type, status: orders.status, createdAt: orders.createdAt,
  destAr: sql<string | null>`coalesce(${dest.nameAr}, ${pDest.nameAr}, ${tTo.nameAr}, ${cPort.nameAr})`,
  destEn: sql<string | null>`coalesce(${dest.nameEn}, ${pDest.nameEn}, ${tTo.nameEn}, ${cPort.nameEn})`,
  mode: sql<string | null>`coalesce(${shippingDetails.mode}, ${customsDetails.mode})`,
};

function listConds(customerId: string, f: ListFilter) {
  const conds: SQL[] = [eq(orders.customerId, customerId)];
  if (f.type) conds.push(eq(orders.type, f.type));
  if (f.statuses?.length) conds.push(inArray(orders.status, f.statuses));
  // The search box: the order number, what the goods are, or a city of the route. The cities and the description live
  // in the shipping details, looked up with EXISTS so the same condition serves the rows and the counts (no joins needed).
  const no = qWhere(f.q, [orders.orderNo]);
  const ship = qWhere(f.q, [sql`sd.cargo_description`, sql`c1.name_ar`, sql`c1.name_en`, sql`c2.name_ar`, sql`c2.name_en`]);
  if (no && ship) conds.push(sql`(${no} or exists (select 1 from shipping_details sd left join cities c1 on c1.id = sd.dest_city_id left join cities c2 on c2.id = sd.cn_city_id where sd.order_id = ${orders.id} and (${ship})))`);
  return and(...conds);
}

async function listQuery(customerId: string, f: ListFilter, limit: number, offset = 0) {
  const db = await getDb();
  return db
    .select(listCols)
    .from(orders)
    .leftJoin(shippingDetails, eq(shippingDetails.orderId, orders.id))
    .leftJoin(dest, eq(dest.id, shippingDetails.destCityId))
    .leftJoin(purchaseDetails, eq(purchaseDetails.orderId, orders.id))
    .leftJoin(pDest, eq(pDest.id, purchaseDetails.destCityId))
    .leftJoin(transportDetails, eq(transportDetails.orderId, orders.id))
    .leftJoin(tTo, eq(tTo.id, transportDetails.toCityId))
    .leftJoin(customsDetails, eq(customsDetails.orderId, orders.id))
    .leftJoin(cPort, eq(cPort.id, customsDetails.portId))
    .where(listConds(customerId, f))
    .orderBy(desc(orders.createdAt))
    .limit(limit)
    .offset(offset);
}

export const ordersRepo = {
  async countByStatus(customerId: string) {
    const db = await getDb();
    return db.select({ status: orders.status, n: count() }).from(orders).where(eq(orders.customerId, customerId)).groupBy(orders.status);
  },
  /** Counts per order type for the list tabs (with the current status / search filter). */
  async countByType(customerId: string, f: Omit<ListFilter, 'type'>) {
    const db = await getDb();
    return db.select({ type: orders.type, n: count() }).from(orders).where(listConds(customerId, f)).groupBy(orders.type);
  },
  async list(customerId: string, f: { type?: string; status?: string; limit?: number }) {
    return listQuery(customerId, { type: f.type, statuses: f.status ? [f.status] : undefined }, f.limit ?? 200);
  },
  /** One page of the orders list plus the total for pagination. */
  async page(customerId: string, f: ListFilter, page: number, size = 20) {
    const db = await getDb();
    const [rows, [{ n }]] = await Promise.all([
      listQuery(customerId, f, size, (page - 1) * size),
      db.select({ n: count() }).from(orders).where(listConds(customerId, f)),
    ]);
    return { rows, total: n };
  },
  async detail(customerId: string, id: string) {
    const db = await getDb();
    const [o] = await db
      .select({ order: orders, ship: shippingDetails, destAr: dest.nameAr, destEn: dest.nameEn, originAr: origin.nameAr, originEn: origin.nameEn, portAr: ports.nameAr, portEn: ports.nameEn, address: addresses })
      .from(orders)
      .leftJoin(shippingDetails, eq(shippingDetails.orderId, orders.id))
      .leftJoin(dest, eq(dest.id, shippingDetails.destCityId))
      .leftJoin(origin, eq(origin.id, shippingDetails.cnCityId))
      .leftJoin(ports, eq(ports.id, shippingDetails.portId))
      .leftJoin(addresses, eq(addresses.id, orders.addressId))
      .where(and(eq(orders.id, id), eq(orders.customerId, customerId)))
      .limit(1);
    if (!o) return null;
    const [history, containers, suppliers] = await Promise.all([
      db.select().from(orderStatusHistory).where(eq(orderStatusHistory.orderId, id)).orderBy(asc(orderStatusHistory.createdAt)),
      db.select().from(orderContainers).where(eq(orderContainers.orderId, id)),
      db.select().from(orderSuppliers).where(eq(orderSuppliers.orderId, id)),
    ]);
    return { ...o, history, containers, suppliers };
  },
  /** Small order header; customerId limits it to the owner (omit only for staff). */
  async brief(id: string, customerId?: string) {
    const db = await getDb();
    const [o] = await db.select({ id: orders.id, orderNo: orders.orderNo, type: orders.type, status: orders.status, customerId: orders.customerId, addressId: orders.addressId, notes: orders.notes })
      .from(orders).where(customerId ? and(eq(orders.id, id), eq(orders.customerId, customerId)) : eq(orders.id, id)).limit(1);
    return o ?? null;
  },
  /**
   * Type-specific details of one order, with city / port / address names. No ownership filter:
   * callers (customer order page, staff console) check access to the order first.
   */
  async typeDetails(id: string) {
    const db = await getDb();
    const [o] = await db.select({ order: orders, address: addresses, cityAr: cities.nameAr, cityEn: cities.nameEn })
      .from(orders).leftJoin(addresses, eq(addresses.id, orders.addressId)).leftJoin(cities, eq(cities.id, addresses.cityId))
      .where(eq(orders.id, id)).limit(1);
    if (!o) return null;
    const addr = o.address ? { ...o.address, cityAr: o.cityAr, cityEn: o.cityEn } : null;
    const base = { order: o.order, address: addr };
    if (o.order.type === 'shipping') {
      const [d] = await db.select({ d: shippingDetails, destAr: dest.nameAr, destEn: dest.nameEn, originAr: origin.nameAr, originEn: origin.nameEn, portAr: ports.nameAr, portEn: ports.nameEn })
        .from(shippingDetails)
        .leftJoin(dest, eq(dest.id, shippingDetails.destCityId)).leftJoin(origin, eq(origin.id, shippingDetails.cnCityId)).leftJoin(ports, eq(ports.id, shippingDetails.portId))
        .where(eq(shippingDetails.orderId, id)).limit(1);
      const [containers, suppliers] = await Promise.all([
        db.select().from(orderContainers).where(eq(orderContainers.orderId, id)),
        db.select().from(orderSuppliers).where(eq(orderSuppliers.orderId, id)),
      ]);
      return { ...base, kind: 'shipping' as const, shipping: d ?? null, containers, suppliers };
    }
    if (o.order.type === 'customs') {
      const [d] = await db.select({ d: customsDetails, portAr: ports.nameAr, portEn: ports.nameEn })
        .from(customsDetails).leftJoin(ports, eq(ports.id, customsDetails.portId)).where(eq(customsDetails.orderId, id)).limit(1);
      return { ...base, kind: 'customs' as const, customs: d ?? null };
    }
    if (o.order.type === 'purchase') {
      const [[d], items] = await Promise.all([
        db.select({ d: purchaseDetails, destAr: dest.nameAr, destEn: dest.nameEn }).from(purchaseDetails)
          .leftJoin(dest, eq(dest.id, purchaseDetails.destCityId)).where(eq(purchaseDetails.orderId, id)).limit(1),
        db.select().from(purchaseItems).where(eq(purchaseItems.orderId, id)).orderBy(asc(purchaseItems.id)),
      ]);
      return { ...base, kind: 'purchase' as const, purchase: d ?? null, items };
    }
    if (o.order.type === 'transport') {
      const drop = alias(addresses, 'drop');
      const dropCity = alias(cities, 'drop_city');
      const [d] = await db.select({ d: transportDetails, fromAr: tFrom.nameAr, fromEn: tFrom.nameEn, toAr: tTo.nameAr, toEn: tTo.nameEn, drop, dropCityAr: dropCity.nameAr, dropCityEn: dropCity.nameEn })
        .from(transportDetails)
        .leftJoin(tFrom, eq(tFrom.id, transportDetails.fromCityId)).leftJoin(tTo, eq(tTo.id, transportDetails.toCityId))
        .leftJoin(drop, eq(drop.id, transportDetails.dropoffAddressId)).leftJoin(dropCity, eq(dropCity.id, drop.cityId))
        .where(eq(transportDetails.orderId, id)).limit(1);
      return { ...base, kind: 'transport' as const, transport: d ?? null };
    }
    return { ...base, kind: 'other' as const };
  },
  /** The order's packing list with its carton rows and items (null when none was saved). */
  async packing(orderId: string) {
    const db = await getDb();
    const [list] = await db.select().from(packingLists).where(eq(packingLists.orderId, orderId)).limit(1);
    if (!list) return null;
    const rows = await db.select().from(packingCartons).where(eq(packingCartons.packingListId, list.id)).orderBy(asc(packingCartons.position), asc(packingCartons.id));
    const items = rows.length ? await db.select().from(packingItems).where(inArray(packingItems.cartonId, rows.map((r) => r.id))).orderBy(asc(packingItems.id)) : [];
    return { ...list, cartons: rows.map((r) => ({ ...r, items: items.filter((i) => i.cartonId === r.id) })) };
  },
  async activeShipments(customerId: string) {
    const db = await getDb();
    return db
      .select({ id: shipments.id, trackingNo: shipments.trackingNo, stage: shipments.stage, eta: shipments.eta, cbm: shipments.cbm, weightKg: shipments.weightKg, orderId: orders.id, destAr: dest.nameAr, destEn: dest.nameEn })
      .from(shipments)
      .innerJoin(orders, eq(orders.id, shipments.orderId))
      .leftJoin(shippingDetails, eq(shippingDetails.orderId, orders.id))
      .leftJoin(dest, eq(dest.id, shippingDetails.destCityId))
      .where(and(eq(orders.customerId, customerId), notInArray(shipments.stage, ['delivered'])))
      .orderBy(desc(shipments.createdAt));
  },
  async refData() {
    const db = await getDb();
    const [c, p] = await Promise.all([
      db.select().from(cities).where(inArray(cities.country, ['CN', ...DEST_COUNTRIES])).orderBy(asc(cities.id)),
      db.select().from(ports).orderBy(asc(ports.id)),
    ]);
    return { cities: c, ports: p };
  },
  /** Country of each city / port id, to check that a choice matches the chosen country. */
  async places(cityIds: number[], portIds: number[]) {
    const db = await getDb();
    const [c, p] = await Promise.all([
      cityIds.length ? db.select({ id: cities.id, country: cities.country }).from(cities).where(inArray(cities.id, cityIds)) : [],
      portIds.length ? db.select({ id: ports.id, country: ports.country, kind: ports.kind }).from(ports).where(inArray(ports.id, portIds)) : [],
    ]);
    return { cities: new Map(c.map((r) => [r.id, r.country])), ports: new Map(p.map((r) => [r.id, r])) };
  },
  async addressOwned(customerId: string, id: string) {
    const db = await getDb();
    const [r] = await db.select({ id: addresses.id, country: addresses.country }).from(addresses).where(and(eq(addresses.id, id), eq(addresses.customerId, customerId))).limit(1);
    return r ?? null;
  },
  async orderNoExists(no: string) {
    const db = await getDb();
    const [r] = await db.select({ n: count() }).from(orders).where(eq(orders.orderNo, no));
    return r.n > 0;
  },
  async byIdempotencyKey(key: string) {
    const db = await getDb();
    const [r] = await db.select({ id: orders.id, orderNo: orders.orderNo, customerId: orders.customerId }).from(orders).where(eq(orders.idempotencyKey, key)).limit(1);
    return r ?? null;
  },
};
