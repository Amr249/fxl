import 'server-only';
import { cache } from 'react';
import { and, asc, count, desc, eq, ilike, inArray, isNull, lt, ne, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb, schema as s } from '@/db';
import { qWhere } from '@/lib/search-sql';
import { ksaDay } from '@/modules/crm/dates';
import { CAPACITY_CBM, FILTER_STAGES, type ContainerFilter } from './rules';

const { containers, containerEvents, shipments, orders, customers, ports, staffUsers, shippingDetails, packingLists } = s;
const loading = alias(ports, 'loading_port');
const arrival = alias(ports, 'arrival_port');

/** Today as a day in Saudi Arabia: a preparation deadline before it has passed. */
export const containerToday = () => ksaDay(new Date());
const like = (q: string) => `%${q.replace(/[%_\\]/g, (m) => '\\' + m)}%`;
const notDeparted = () => inArray(containers.status, FILTER_STAGES.china);
const lateWhere = () => and(notDeparted(), lt(containers.prepDeadlineOn, containerToday()));

const cols = {
  id: containers.id, number: containers.number, carrier: containers.carrier, type: containers.type, voyage: containers.voyage,
  loadingPortId: containers.loadingPortId, arrivalPortId: containers.arrivalPortId,
  departureOn: containers.departureOn, etaOn: containers.etaOn, prepDeadlineOn: containers.prepDeadlineOn,
  status: containers.status, note: containers.note, createdBy: containers.createdBy, createdAt: containers.createdAt,
  loadingAr: loading.nameAr, loadingEn: loading.nameEn, arrivalAr: arrival.nameAr, arrivalEn: arrival.nameEn,
};
// a shipment's volume by the same order as linked(): its own figure, else the packing list, else the warehouse receipts
const shipmentCbm = sql`coalesce(sh.cbm, nullif((select pl.total_cbm from packing_lists pl where pl.order_id = sh.order_id limit 1), 0), nullif((select sum(w.cbm) from warehouse_receipts w where w.order_id = sh.order_id), 0))`;
// table-qualified by hand: drizzle drops the table name in a select from one table, and `id` would then mean the shipment's
const loadedCbm = sql<number>`(select coalesce(sum(${shipmentCbm}), 0)::float8 from shipments sh where sh.container_id = containers.id)`.mapWith(Number);
/** Shipments in the container without any volume: the room left is then less than it looks. */
const unmeasured = sql<number>`(select count(*)::int from shipments sh where sh.container_id = containers.id and ${shipmentCbm} is null)`.mapWith(Number);
const capacity = sql`(case containers.type ${sql.join(Object.entries(CAPACITY_CBM).map(([k, v]) => sql`when ${sql.raw(`'${k}'`)} then ${sql.raw(String(v))}`), sql` `)} else 0 end)`;
const spaceWhere = () => and(notDeparted(), sql`${capacity} > ${loadedCbm}`);
const num = (v: string | number | null | undefined) => (v == null ? null : Number(v));

export type ContainerRow = NonNullable<Awaited<ReturnType<typeof containersRepo.get>>>;
export type LoadRow = Awaited<ReturnType<typeof containersRepo.linked>>[number];

export const containersRepo = {
  async list(f: { filter: ContainerFilter; q?: string; page: number; size: number }) {
    const db = await getDb();
    const conds: (SQL | undefined)[] = [
      f.filter === 'late' ? lateWhere() : f.filter === 'space' ? spaceWhere() : f.filter === 'all' ? undefined : inArray(containers.status, FILTER_STAGES[f.filter]),
      // the container number, the shipping line, the trip number, the note, and either port's name
      qWhere(f.q, [
        containers.number, containers.carrier, containers.voyage, containers.note,
        sql`(select p.name_ar || ' ' || p.name_en from ports p where p.id = ${containers.loadingPortId})`,
        sql`(select p.name_ar || ' ' || p.name_en from ports p where p.id = ${containers.arrivalPortId})`,
      ]),
    ];
    const where = and(...conds);
    const [rows, [{ n }]] = await Promise.all([
      db.select({ ...cols, shipments: sql<number>`(select count(*)::int from shipments sh where sh.container_id = ${containers.id})`.mapWith(Number), loadedCbm, unmeasured })
        .from(containers).leftJoin(loading, eq(loading.id, containers.loadingPortId)).leftJoin(arrival, eq(arrival.id, containers.arrivalPortId))
        .where(where).orderBy(desc(containers.createdAt), asc(containers.id)).limit(f.size).offset((f.page - 1) * f.size),
      db.select({ n: count() }).from(containers).where(where),
    ]);
    return { rows, total: n };
  },

  async get(id: string) {
    const db = await getDb();
    const [c] = await db.select({ ...cols, creator: staffUsers.name }).from(containers)
      .leftJoin(loading, eq(loading.id, containers.loadingPortId)).leftJoin(arrival, eq(arrival.id, containers.arrivalPortId))
      .leftJoin(staffUsers, eq(staffUsers.id, containers.createdBy))
      .where(eq(containers.id, id)).limit(1);
    return c ?? null;
  },

  /** The container a shipment rides in, for the staff shipment page. */
  async brief(id: string) {
    const db = await getDb();
    const [c] = await db.select({ id: containers.id, number: containers.number }).from(containers).where(eq(containers.id, id)).limit(1);
    return c ?? null;
  },

  /** Sea and dry ports for the two port pickers. */
  async ports() {
    const db = await getDb();
    return db.select({ id: ports.id, country: ports.country, nameAr: ports.nameAr, nameEn: ports.nameEn }).from(ports)
      .where(inArray(ports.kind, ['sea', 'dry'])).orderBy(asc(ports.id));
  },

  /**
   * The loading list: the container's shipments with the customer and their measurements.
   * Volume and weight: the shipment's own figures, else the order's packing list, else the warehouse receipts of the order.
   * Cartons: the warehouse receipts of the order (what was really received), else the packing list. null = not measured.
   */
  async linked(containerId: string) {
    const db = await getDb();
    const rows = await db.select({
      id: shipments.id, trackingNo: shipments.trackingNo, containerTracking: shipments.containerTracking, stage: shipments.stage,
      cbm: shipments.cbm, weightKg: shipments.weightKg, orderId: orders.id, orderNo: orders.orderNo,
      customerId: customers.id, customer: customers.fullName, accountCode: customers.accountCode,
      plCartons: packingLists.totalCartons, plCbm: packingLists.totalCbm, plKg: packingLists.totalKg,
      wrCartons: sql<number | null>`(select sum(w.cartons)::int from warehouse_receipts w where w.order_id = ${orders.id})`,
      wrCbm: sql<string | null>`(select sum(w.cbm)::text from warehouse_receipts w where w.order_id = ${orders.id})`,
      wrKg: sql<string | null>`(select sum(w.weight_kg)::text from warehouse_receipts w where w.order_id = ${orders.id})`,
    }).from(shipments)
      .innerJoin(orders, eq(orders.id, shipments.orderId)).innerJoin(customers, eq(customers.id, orders.customerId))
      .leftJoin(packingLists, eq(packingLists.orderId, orders.id))
      .where(eq(shipments.containerId, containerId)).orderBy(asc(customers.fullName), asc(shipments.id));
    const pos = (v: string | number | null | undefined) => { const x = num(v); return x != null && x > 0 ? x : null; };
    return rows.map((r) => ({
      id: r.id, trackingNo: r.trackingNo, containerTracking: r.containerTracking, stage: r.stage, orderId: r.orderId, orderNo: r.orderNo,
      customerId: r.customerId, customer: r.customer, accountCode: r.accountCode,
      cartons: pos(r.wrCartons) ?? pos(r.plCartons),
      weightKg: num(r.weightKg) ?? pos(r.plKg) ?? pos(r.wrKg),
      cbm: num(r.cbm) ?? pos(r.plCbm) ?? pos(r.wrCbm),
    }));
  },

  /** Sea shipments that can be added: not in a container and not delivered. Search by tracking, order number or customer. */
  async candidates(q: string | undefined, limit = 8) {
    const db = await getDb();
    const sea = or(eq(shipments.mode, 'sea'), and(isNull(shipments.mode), eq(shippingDetails.mode, 'sea')));
    const find = qWhere(q, [shipments.trackingNo, orders.orderNo, customers.fullName, customers.companyName, customers.accountCode], { phone: [customers.phone] });
    return db.select({
      id: shipments.id, trackingNo: shipments.trackingNo, stage: shipments.stage, orderNo: orders.orderNo, customer: customers.fullName,
      cbm: sql<number | null>`(select ${shipmentCbm}::float8 from shipments sh where sh.id = ${shipments.id})`,
    })
      .from(shipments).innerJoin(orders, eq(orders.id, shipments.orderId)).innerJoin(customers, eq(customers.id, orders.customerId))
      .leftJoin(shippingDetails, eq(shippingDetails.orderId, orders.id))
      .where(and(isNull(shipments.containerId), ne(shipments.stage, 'delivered'), sea, find)).orderBy(desc(shipments.createdAt)).limit(limit);
  },

  async events(containerId: string) {
    const db = await getDb();
    return db.select({
      id: containerEvents.id, stage: containerEvents.stage, note: containerEvents.note, etaOn: containerEvents.etaOn,
      shipmentsMoved: containerEvents.shipmentsMoved, customersNotified: containerEvents.customersNotified, createdAt: containerEvents.createdAt, by: staffUsers.name,
    }).from(containerEvents).leftJoin(staffUsers, eq(staffUsers.id, containerEvents.createdBy))
      .where(eq(containerEvents.containerId, containerId)).orderBy(desc(containerEvents.createdAt)).limit(100);
  },

  /** Room left in the containers that have not departed: their number, how many still have room, and the free volume together. */
  async space() {
    const db = await getDb();
    const free = sql`greatest(${capacity} - ${loadedCbm}, 0)`;
    const [r] = await db.select({
      open: count(), withSpace: sql<number>`count(*) filter (where ${free} > 0)`.mapWith(Number), left: sql<number>`coalesce(sum(${free}), 0)::float8`.mapWith(Number),
    }).from(containers).where(notDeparted());
    return r;
  },

  /** Containers that can still take goods, the nearest preparation deadline first (dashboard card). */
  async withSpace(limit: number) {
    const db = await getDb();
    return db.select({ id: containers.id, number: containers.number, type: containers.type, prepDeadlineOn: containers.prepDeadlineOn, loadedCbm, unmeasured })
      .from(containers).where(spaceWhere()).orderBy(sql`${containers.prepDeadlineOn} asc nulls last`, asc(containers.id)).limit(limit);
  },

  /** Late containers, the most overdue first (dashboard card). */
  async late(limit: number) {
    const db = await getDb();
    return db.select({ id: containers.id, number: containers.number, prepDeadlineOn: containers.prepDeadlineOn, status: containers.status, carrier: containers.carrier })
      .from(containers).where(lateWhere()).orderBy(asc(containers.prepDeadlineOn), asc(containers.id)).limit(limit);
  },
};

/** How many containers are late (preparation deadline passed, not departed): the sidebar badge. Cached per request. */
export const lateContainersCount = cache(async (): Promise<number> => {
  const db = await getDb();
  const [r] = await db.select({ n: count() }).from(containers).where(lateWhere());
  return r?.n ?? 0;
});
