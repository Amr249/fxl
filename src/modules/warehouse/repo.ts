import 'server-only';
import { and, count, desc, eq, inArray, isNotNull, isNull, ne, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb, schema } from '@/db';
import { qWhere } from '@/lib/search-sql';
import { RECEIPT_REF, UNSET, type CheckFilter } from './schema';

const { warehouseReceipts: wr, warehouseReceiptPhotos: wp, customers, orders, files } = schema;
const forOrder = alias(orders, 'for_order');

export type ReceiptRow = typeof wr.$inferSelect;
/** kind: stage the photo was taken at (received | before_packing | after_packing). */
export type Photo = { id: string; name: string; size: number; mime: string; refId: string; kind: string };

// Volume of the order the goods belong to: expected = its packing list, received = all its receipts. Columns are qualified by hand.
const receiptOrder = sql.raw('coalesce(warehouse_receipts.for_order_id, warehouse_receipts.order_id)');
export const expectedCbm = sql<number | null>`(select nullif(pl.total_cbm, 0)::float8 from packing_lists pl where pl.order_id = ${receiptOrder})`;
export const receivedCbm = sql<number | null>`(select case when count(*) = count(w2.cbm) then sum(w2.cbm)::float8 end from warehouse_receipts w2 where w2.for_order_id = ${receiptOrder} or w2.order_id = ${receiptOrder})`;
// Both volumes are stored to three decimal places. Unmeasured receipts are never shortages.
export const cbmState = (received: number, expected: number) =>
  received === expected ? 'full' : received < expected ? 'partial' : 'excess';

/** Conditions of the check filters (match, permits, volume). */
export function checkWhere(f: CheckFilter): SQL[] {
  const c: SQL[] = [];
  if (f.match) c.push(f.match === UNSET ? isNull(wr.goodsMatch) : eq(wr.goodsMatch, f.match));
  if (f.permits) c.push(f.permits === UNSET ? isNull(wr.permits) : eq(wr.permits, f.permits));
  if (f.cbm === 'full') c.push(sql`${receivedCbm} = ${expectedCbm}`);
  if (f.cbm === 'partial') c.push(sql`${receivedCbm} < ${expectedCbm}`);
  if (f.cbm === 'excess') c.push(sql`${receivedCbm} > ${expectedCbm}`);
  return c;
}

export const warehouseRepo = {
  async receiptNoExists(no: string) {
    const db = await getDb();
    const [r] = await db.select({ id: wr.id }).from(wr).where(eq(wr.receiptNo, no)).limit(1);
    return !!r;
  },

  /** All receipts of one customer, newest first, with the order number they are reserved / shipped with. */
  async forCustomer(customerId: string) {
    const db = await getDb();
    return db.select({ r: wr, orderNo: orders.orderNo }).from(wr).leftJoin(orders, eq(orders.id, wr.orderId))
      .where(eq(wr.customerId, customerId)).orderBy(desc(wr.receivedAt)).limit(500);
  },

  /** One page of the customer's receipts in one status, newest first, with the order number they are reserved / shipped with. `q` searches them. */
  async customerPage(customerId: string, status: string, page: number, size: number, q?: string) {
    const db = await getDb();
    const where = and(eq(wr.customerId, customerId), eq(wr.status, status), qWhere(q, [
      wr.receiptNo, wr.supplierName, wr.description, wr.courierTrackingNo, sql`(select o.order_no from orders o where o.id = ${wr.orderId})`,
    ]));
    const [rows, [{ n }]] = await Promise.all([
      db.select({ r: wr, orderNo: orders.orderNo }).from(wr).leftJoin(orders, eq(orders.id, wr.orderId))
        .where(where).orderBy(desc(wr.receivedAt), desc(wr.id)).limit(size).offset((page - 1) * size),
      db.select({ n: count() }).from(wr).where(where),
    ]);
    return { rows, total: n };
  },

  /** Per status for one customer: how many receipts, and their cartons, weight and volume (the totals above the paged lists). */
  async customerTotals(customerId: string) {
    const db = await getDb();
    return db.select({
      status: wr.status, n: count(),
      cartons: sql<number>`coalesce(sum(${wr.cartons}), 0)::int`.mapWith(Number),
      kg: sql<number>`coalesce(sum(${wr.weightKg}), 0)::float8`.mapWith(Number),
      cbm: sql<number>`coalesce(sum(${wr.cbm}), 0)::float8`.mapWith(Number),
    }).from(wr).where(eq(wr.customerId, customerId)).groupBy(wr.status);
  },

  /** The customer's own receipts among `ids` (any status). */
  async ownByIds(customerId: string, ids: string[]) {
    if (!ids.length) return [];
    const db = await getDb();
    return db.select().from(wr).where(and(eq(wr.customerId, customerId), inArray(wr.id, ids)));
  },

  async forOrder(orderId: string) {
    const db = await getDb();
    return db.select().from(wr).where(eq(wr.orderId, orderId)).orderBy(desc(wr.receivedAt));
  },

  async byId(id: string) {
    const db = await getDb();
    const [r] = await db.select().from(wr).where(eq(wr.id, id)).limit(1);
    return r ?? null;
  },

  /** Photos linked to receipts (files.refType = warehouse_receipt). customerView hides internal files. */
  async photos(receiptIds: string[], opts: { customerView?: boolean } = {}): Promise<Photo[]> {
    if (!receiptIds.length) return [];
    const db = await getDb();
    const rows = await db.select({ id: files.id, name: files.name, size: files.size, mime: files.mime, refId: files.refId, kind: wp.kind }).from(files)
      .leftJoin(wp, eq(wp.fileId, files.id))
      .where(and(eq(files.refType, RECEIPT_REF), inArray(files.refId, receiptIds), isNull(files.deletedAt), ...(opts.customerView ? [eq(files.visibleToCustomer, 1)] : [])))
      .orderBy(files.createdAt);
    return rows.map((r) => ({ ...r, refId: r.refId ?? '', kind: r.kind ?? 'received' }));
  },

  /** Staff list with filters (status, search on receipt no / account code / customer name). */
  async staffList(f: CheckFilter & { status?: string; ready?: boolean; waybill?: boolean; q?: string; page: number; size: number }) {
    const db = await getDb();
    const conds: SQL[] = [];
    if (f.status) conds.push(eq(wr.status, f.status));
    if (f.ready) conds.push(isNotNull(wr.readyAt), ne(wr.status, 'shipped'));
    if (f.waybill) conds.push(isNull(wr.waybillSentAt), ne(wr.status, 'shipped')); // the waybill or the photos are missing
    conds.push(...checkWhere(f));
    // receipt number, customer (name, company, account code, phone), supplier, goods, courier tracking, and the order it belongs to
    const found = qWhere(f.q, [
      wr.receiptNo, customers.accountCode, customers.fullName, customers.companyName, wr.supplierName, wr.description, wr.courierTrackingNo,
      sql`(select o.order_no from orders o where o.id = coalesce(${wr.forOrderId}, ${wr.orderId}))`,
    ], { phone: [customers.phone] });
    if (found) conds.push(found);
    const where = conds.length ? and(...conds) : undefined;
    const [rows, [{ n }]] = await Promise.all([
      db.select({ r: wr, accountCode: customers.accountCode, fullName: customers.fullName, companyName: customers.companyName, orderNo: orders.orderNo, forOrderNo: forOrder.orderNo, expectedCbm, receivedCbm })
        .from(wr).innerJoin(customers, eq(customers.id, wr.customerId)).leftJoin(orders, eq(orders.id, wr.orderId)).leftJoin(forOrder, eq(forOrder.id, wr.forOrderId))
        .where(where).orderBy(desc(wr.receivedAt)).limit(f.size).offset((f.page - 1) * f.size),
      db.select({ n: count() }).from(wr).innerJoin(customers, eq(customers.id, wr.customerId)).where(where),
    ]);
    return { rows, total: n };
  },

  async statusCounts() {
    const db = await getDb();
    return db.select({ status: wr.status, n: count() }).from(wr).groupBy(wr.status);
  },

  /** Receipts flagged ready to ship that are still in the warehouse. */
  async readyCount() {
    const db = await getDb();
    const [x] = await db.select({ n: count() }).from(wr).where(and(isNotNull(wr.readyAt), ne(wr.status, 'shipped')));
    return x?.n ?? 0;
  },

  /** Receipts still in the warehouse whose waybill or photos are missing. */
  async waybillCount() {
    const db = await getDb();
    const [x] = await db.select({ n: count() }).from(wr).where(and(isNull(wr.waybillSentAt), ne(wr.status, 'shipped')));
    return x?.n ?? 0;
  },

  async idByNo(no: string) {
    const db = await getDb();
    const [x] = await db.select({ id: wr.id }).from(wr).where(eq(wr.receiptNo, no)).limit(1);
    return x?.id ?? null;
  },

  async customer(id: string) {
    const db = await getDb();
    const [c] = await db.select({ id: customers.id, accountCode: customers.accountCode, fullName: customers.fullName, companyName: customers.companyName, phone: customers.phone, country: customers.country })
      .from(customers).where(eq(customers.id, id)).limit(1);
    return c ?? null;
  },
};
