import 'server-only';
import { and, asc, count, desc, eq, inArray, ne, notInArray, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb, schema } from '@/db';
import { qWhere } from '@/lib/search-sql';
import { LATE_DAYS } from './schema';

const { warehouseReceipts: wr, warehouseConsolidations: wc, warehouseReceiptLines: wl, customers, orders, packingLists, purchaseItems, staffUsers, shipments } = schema;
type Db = Awaited<ReturnType<typeof getDb>>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
const forOrder = alias(orders, 'for_order');

export type MatchItem = { id: number; name: string; qty: number; received: number; flagged: boolean };
/** Expected vs received for one order. complete = null when the order lists nothing to expect. */
export type OrderMatch = {
  orderId: string; orderNo: string; type: string; status: string; customerId: string;
  expectedCartons: number | null; receivedCartons: number; receipts: number;
  /** Volume (m³): packing list against receipts. Shown only; `complete` follows cartons and items. */
  expectedCbm: number | null; receivedCbm: number | null;
  items: MatchItem[]; complete: boolean | null;
};
export type IncompleteRow = {
  orderId: string; orderNo: string; type: string; customerId: string; fullName: string; accountCode: string;
  expCartons: number; recCartons: number; expQty: number; recQty: number; receipts: number; acceptedAt: string | Date | null; reason: 'short' | 'late';
};

/** Receipts that count for an order: recorded for it, or reserved / shipped with it. */
const ofOrder = (orderId: string) => or(eq(wr.forOrderId, orderId), eq(wr.orderId, orderId))!;

/**
 * Orders still being worked on (accepted / processing) that list expected goods (packing list cartons or purchase items) and
 * either have a receipt but fewer cartons / item quantities than expected ('short'), or have no receipt LATE_DAYS after
 * the order was accepted and no shipment yet ('late').
 */
const incompleteSub = sql`(
    select o.id, o.order_no, o.type, o.customer_id,
      coalesce((select pl.total_cartons from packing_lists pl where pl.order_id = o.id), 0)::int as exp_cartons,
      coalesce((select sum(pi.qty) from purchase_items pi where pi.order_id = o.id), 0)::int as exp_qty,
      coalesce((select min(h.created_at) from order_status_history h where h.order_id = o.id and h.to_status = 'accepted'), o.submitted_at, o.created_at) as accepted_at,
      (select count(*) from warehouse_receipts r where r.for_order_id = o.id or r.order_id = o.id)::int as receipts,
      coalesce((select sum(r.cartons) from warehouse_receipts r where r.for_order_id = o.id or r.order_id = o.id), 0)::int as rec_cartons,
      coalesce((select sum(least(pi.qty, coalesce((select sum(l.qty) from warehouse_receipt_lines l where l.purchase_item_id = pi.id), 0)))
        from purchase_items pi where pi.order_id = o.id), 0)::int as rec_qty,
      exists (select 1 from shipments s where s.order_id = o.id) as has_shipment
    from orders o where o.status in ('accepted', 'processing')
  ) e`;
const incompleteWhere = sql`
  where (e.exp_cartons > 0 or e.exp_qty > 0) and (
    (e.receipts > 0 and (e.rec_cartons < e.exp_cartons or e.rec_qty < e.exp_qty))
    or (e.receipts = 0 and not e.has_shipment and e.accepted_at < now() - (${LATE_DAYS}::int * interval '1 day'))
  )`;

/** Search of the incomplete-goods list: order number and customer (name, company, account code, phone). */
const incompleteQ = (q?: string) => {
  const w = qWhere(q, [sql`e.order_no`, sql`c.full_name`, sql`c.company_name`, sql`c.account_code`], { phone: [sql`c.phone`] });
  return w ? sql`and (${w})` : sql``;
};
/** Search of the batches list: batch number, note, customer (name, company, account code, phone), and the numbers of its receipts. */
const batchQ = (q?: string) => qWhere(q, [
  wc.batchNo, wc.note, sql`(select c.full_name || ' ' || coalesce(c.company_name, '') || ' ' || c.account_code from customers c where c.id = ${wc.customerId})`,
  sql`(select string_agg(r.receipt_no, ' ') from warehouse_receipts r where r.consolidation_id = ${wc.id})`,
], { phone: [sql`(select c.phone from customers c where c.id = ${wc.customerId})`] });

export const opsRepo = {
  /** The customer's orders a new receipt can belong to (not drafts, not closed). */
  async orderOptions(customerId: string) {
    const db = await getDb();
    return db.select({ id: orders.id, orderNo: orders.orderNo, type: orders.type, status: orders.status }).from(orders)
      .where(and(eq(orders.customerId, customerId), notInArray(orders.status, ['draft', 'cancelled', 'rejected', 'completed'])))
      .orderBy(desc(orders.createdAt)).limit(40);
  },

  async order(id: string) {
    const db = await getDb();
    const [o] = await db.select({ id: orders.id, orderNo: orders.orderNo, type: orders.type, status: orders.status, customerId: orders.customerId })
      .from(orders).where(eq(orders.id, id)).limit(1);
    return o ?? null;
  },

  /**
   * Inside a transaction: is the order in the incomplete list with reason 'short' (it has a receipt, and fewer cartons or
   * item quantities than expected)? Same rule as `incomplete`, read through `tx` so it sees the change being saved.
   */
  async isShort(tx: Tx | Db, orderId: string): Promise<boolean> {
    const r = await tx.execute(sql`select 1 from ${incompleteSub} ${incompleteWhere} and e.id = ${orderId} and e.receipts > 0 limit 1`);
    return r.rows.length > 0;
  },

  /** The customer's shipments a consolidation batch can leave with: not delivered, newest first. */
  async openShipments(customerId: string) {
    const db = await getDb();
    return db.select({ id: shipments.id, trackingNo: shipments.trackingNo, orderNo: orders.orderNo }).from(shipments)
      .innerJoin(orders, eq(orders.id, shipments.orderId))
      .where(and(eq(orders.customerId, customerId), ne(shipments.stage, 'delivered'))).orderBy(desc(shipments.createdAt)).limit(100);
  },

  async orderMatch(orderId: string): Promise<OrderMatch | null> {
    const db = await getDb();
    const o = await this.order(orderId);
    if (!o) return null;
    const [[pl], items, recs] = await Promise.all([
      db.select({ n: packingLists.totalCartons, cbm: packingLists.totalCbm }).from(packingLists).where(eq(packingLists.orderId, orderId)).limit(1),
      db.select({ id: purchaseItems.id, name: purchaseItems.name, qty: purchaseItems.qty }).from(purchaseItems).where(eq(purchaseItems.orderId, orderId)).orderBy(asc(purchaseItems.id)),
      db.select({ id: wr.id, cartons: wr.cartons, cbm: wr.cbm }).from(wr).where(ofOrder(orderId)),
    ]);
    const lines = items.length
      ? await db.select({ itemId: wl.purchaseItemId, qty: wl.qty, condition: wl.condition }).from(wl).where(inArray(wl.purchaseItemId, items.map((i) => i.id)))
      : [];
    const expectedCartons = pl && pl.n > 0 ? pl.n : null;
    const receivedCartons = recs.reduce((a, r) => a + r.cartons, 0);
    const matched: MatchItem[] = items.map((i) => {
      const mine = lines.filter((l) => l.itemId === i.id);
      return { ...i, received: mine.reduce((a, l) => a + l.qty, 0), flagged: mine.some((l) => l.condition !== 'ok') };
    });
    const hasExpected = expectedCartons != null || matched.length > 0;
    const complete = hasExpected ? (expectedCartons == null || receivedCartons >= expectedCartons) && matched.every((i) => i.received >= i.qty) : null;
    return { orderId: o.id, orderNo: o.orderNo, type: o.type, status: o.status, customerId: o.customerId, expectedCartons, receivedCartons, receipts: recs.length, expectedCbm: Number(pl?.cbm ?? 0) || null, receivedCbm: !recs.length || recs.some((r) => r.cbm == null) ? null : Math.round(recs.reduce((a, r) => a + Number(r.cbm ?? 0), 0) * 1000) / 1000, items: matched, complete };
  },

  /** Oldest first. `offset` pages the list (the total is `incompleteCount`). */
  async incomplete(limit = 200, offset = 0, q?: string): Promise<IncompleteRow[]> {
    const db = await getDb();
    const r = await db.execute(sql`
      select e.id as "orderId", e.order_no as "orderNo", e.type, e.customer_id as "customerId", c.full_name as "fullName", c.account_code as "accountCode",
        e.exp_cartons as "expCartons", e.rec_cartons as "recCartons", e.exp_qty as "expQty", e.rec_qty as "recQty", e.receipts, e.accepted_at as "acceptedAt",
        case when e.receipts > 0 then 'short' else 'late' end as reason
      from ${incompleteSub} join customers c on c.id = e.customer_id ${incompleteWhere} ${incompleteQ(q)}
      order by e.accepted_at asc, e.id asc limit ${limit} offset ${offset}`);
    return r.rows as unknown as IncompleteRow[];
  },

  async incompleteCount(q?: string): Promise<number> {
    const db = await getDb();
    const r = await db.execute(q
      ? sql`select count(*)::int as n from ${incompleteSub} join customers c on c.id = e.customer_id ${incompleteWhere} ${incompleteQ(q)}`
      : sql`select count(*)::int as n from ${incompleteSub} ${incompleteWhere}`);
    return Number((r.rows[0] as { n?: number } | undefined)?.n ?? 0);
  },

  /** One receipt with everything the staff receipt page shows. */
  async receipt(id: string) {
    const db = await getDb();
    const [x] = await db.select({
      r: wr, fullName: customers.fullName, accountCode: customers.accountCode, orderNo: orders.orderNo, forOrderNo: forOrder.orderNo,
      readyByName: staffUsers.name, batchNo: wc.batchNo,
    }).from(wr).innerJoin(customers, eq(customers.id, wr.customerId))
      .leftJoin(orders, eq(orders.id, wr.orderId)).leftJoin(forOrder, eq(forOrder.id, wr.forOrderId))
      .leftJoin(staffUsers, eq(staffUsers.id, wr.readyBy)).leftJoin(wc, eq(wc.id, wr.consolidationId))
      .where(eq(wr.id, id)).limit(1);
    return x ?? null;
  },

  async lines(receiptId: string) {
    const db = await getDb();
    return db.select().from(wl).where(eq(wl.receiptId, receiptId)).orderBy(asc(wl.id));
  },

  async purchaseItems(orderId: string) {
    const db = await getDb();
    return db.select({ id: purchaseItems.id, name: purchaseItems.name, qty: purchaseItems.qty }).from(purchaseItems).where(eq(purchaseItems.orderId, orderId)).orderBy(asc(purchaseItems.id));
  },

  /** Goods statement: everything of the customer still in the warehouse (not shipped), oldest first. `page` reads one page of it. */
  async statement(customerId: string, page?: { page: number; size: number }) {
    const db = await getDb();
    return db.select({
      r: wr, orderNo: orders.orderNo, forOrderNo: forOrder.orderNo, readyByName: staffUsers.name, batchNo: wc.batchNo,
    }).from(wr).leftJoin(orders, eq(orders.id, wr.orderId)).leftJoin(forOrder, eq(forOrder.id, wr.forOrderId))
      .leftJoin(staffUsers, eq(staffUsers.id, wr.readyBy)).leftJoin(wc, eq(wc.id, wr.consolidationId))
      .where(and(eq(wr.customerId, customerId), ne(wr.status, 'shipped'))).orderBy(asc(wr.receivedAt), asc(wr.id))
      .limit(page?.size ?? 1000).offset(page ? (page.page - 1) * page.size : 0);
  },

  /** The whole statement in numbers: how many receipts, and their cartons, weight and volume (shown under every page). */
  async statementTotals(customerId: string) {
    const db = await getDb();
    const [x] = await db.select({
      n: count(),
      cartons: sql<number>`coalesce(sum(${wr.cartons}), 0)::int`.mapWith(Number),
      kg: sql<number>`coalesce(sum(${wr.weightKg}), 0)::float8`.mapWith(Number),
      cbm: sql<number>`coalesce(sum(${wr.cbm}), 0)::float8`.mapWith(Number),
    }).from(wr).where(and(eq(wr.customerId, customerId), ne(wr.status, 'shipped')));
    return x ?? { n: 0, cartons: 0, kg: 0, cbm: 0 };
  },

  /** Consolidation batches with their receipts, newest first. This is what a later shipping step reads to attach a batch. */
  async batches(f: { customerId?: string; status?: 'open' | 'shipped'; limit?: number; offset?: number; q?: string } = {}) {
    const db = await getDb();
    const rows = await db.select({ b: wc, fullName: customers.fullName, accountCode: customers.accountCode, createdByName: staffUsers.name, shipmentTrackingNo: shipments.trackingNo })
      .from(wc).innerJoin(customers, eq(customers.id, wc.customerId)).leftJoin(staffUsers, eq(staffUsers.id, wc.createdBy))
      .leftJoin(shipments, eq(shipments.id, wc.shipmentId))
      .where(and(...(f.customerId ? [eq(wc.customerId, f.customerId)] : []), ...(f.status ? [eq(wc.status, f.status)] : []), batchQ(f.q)))
      .orderBy(desc(wc.createdAt), desc(wc.id)).limit(f.limit ?? 100).offset(f.offset ?? 0);
    const recs = rows.length
      ? await db.select({ id: wr.id, receiptNo: wr.receiptNo, cartons: wr.cartons, consolidationId: wr.consolidationId, status: wr.status })
        .from(wr).where(inArray(wr.consolidationId, rows.map((x) => x.b.id))).orderBy(asc(wr.receivedAt))
      : [];
    return rows.map((x) => ({ ...x, receipts: recs.filter((r) => r.consolidationId === x.b.id) }));
  },

  /** How many batches match (the total for the paged list). */
  async batchesCount(f: { customerId?: string; status?: 'open' | 'shipped'; q?: string } = {}) {
    const db = await getDb();
    const [x] = await db.select({ n: count() }).from(wc)
      .where(and(...(f.customerId ? [eq(wc.customerId, f.customerId)] : []), ...(f.status ? [eq(wc.status, f.status)] : []), batchQ(f.q)));
    return x?.n ?? 0;
  },

  async batch(id: string) {
    const db = await getDb();
    const [b] = await db.select().from(wc).where(eq(wc.id, id)).limit(1);
    return b ?? null;
  },

  async batchNoExists(no: string) {
    const db = await getDb();
    const [b] = await db.select({ id: wc.id }).from(wc).where(eq(wc.batchNo, no)).limit(1);
    return !!b;
  },
};
