import 'server-only';
import { eligibleStaff } from '@/modules/staff/assignment';
import { notifyAssigned } from '@/modules/notify/staff-inbox';
import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { randomDigits } from '@/lib/crypto';
import { err, ok, type Result } from '@/lib/result';
import { ksaDay, ksaNoon } from '@/modules/crm/dates';
import { audit, notify } from '@/modules/notify';
import { purchaseReceived } from '@/modules/purchasing/service';
import { followBatch, followWarehouse } from '@/modules/shipments/auto';
import { opsRepo } from './ops-repo';
import { warehouseRepo } from './repo';
import { needsMismatchNotice, receiptNotice } from './customer-notice';
import { RECEIPT_REF, type CheckInput, type LineInput, type PhotoKind, type WaybillInput } from './schema';
import { syncArrival, syncWaybill } from './waybill';

const { warehouseReceipts: wr, warehouseConsolidations: wc, warehouseReceiptLines: wl, warehouseReceiptPhotos: wp, files, orders, shipments, staffTasks, staffUsers } = schema;
type Db = Awaited<ReturnType<typeof getDb>>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

const staffAudit = (tx: Tx, staffId: string, action: string, entity: string, entityId: string, diff?: unknown) =>
  audit(tx, { actorType: 'staff', actorId: staffId, action, entity, entityId, diff });

/**
 * Keeps the "incomplete goods" task of an order in step. Call it inside the transaction that saved a receipt, its item lines
 * or the order a receipt belongs to. While the order is in the incomplete list with reason 'short' it has exactly one open
 * task of kind 'warehouse_incomplete' (title = the order number, shown as "Incomplete goods for order <no>"; due today),
 * for the order's operations employee, else the employee who recorded its latest receipt, else `by`.
 * The open task is closed when the order is complete (or no longer being worked on). Goods that never arrived ('late') get no task.
 */
export async function syncIncompleteTask(tx: Tx, orderId: string | null | undefined, by: string | null) {
  if (!orderId) return;
  const open = await tx.select({ id: staffTasks.id }).from(staffTasks)
    .where(and(eq(staffTasks.orderId, orderId), eq(staffTasks.kind, 'warehouse_incomplete'), ne(staffTasks.status, 'done'))).orderBy(asc(staffTasks.createdAt));
  const want = await opsRepo.isShort(tx, orderId);
  const close = (want ? open.slice(1) : open).map((t) => t.id);
  if (close.length) await tx.update(staffTasks).set({ status: 'done', doneAt: new Date(), doneBy: by }).where(inArray(staffTasks.id, close));
  if (!want || open.length) return;
  const [o] = await tx.select({ id: orders.id, orderNo: orders.orderNo, customerId: orders.customerId, assignedStaffId: orders.assignedStaffId }).from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!o) return;
  const [last] = await tx.select({ createdBy: wr.createdBy }).from(wr).where(or(eq(wr.forOrderId, orderId), eq(wr.orderId, orderId))).orderBy(desc(wr.receivedAt)).limit(1);
  let assigneeId: string | null = null;
  for (const id of [o.assignedStaffId, last?.createdBy, by]) {
    if (!id) continue;
    const [s] = await tx.select({ id: staffUsers.id }).from(staffUsers).where(and(eq(staffUsers.id, id), eligibleStaff())).limit(1);
    if (s) { assigneeId = s.id; break; }
  }
  if (!assigneeId) return;
  await notifyAssigned(tx, await tx.insert(staffTasks).values({ title: o.orderNo, kind: 'warehouse_incomplete', assigneeId, createdBy: null, customerId: o.customerId, orderId: o.id, dueOn: ksaDay(new Date()) }).returning({ id: staffTasks.id, assigneeId: staffTasks.assigneeId }));
}

/**
 * Inside a transaction: the receipt's goods belong to `order` (or to none). Goods that arrived for a shipping request are
 * reserved for it straight away, so the customer does not pick them for another request; unlinking puts them back in stock.
 */
export async function linkReceiptToOrder(tx: Tx, r: { id: string; status: string; orderId: string | null; forOrderId: string | null }, order: { id: string; type: string } | null) {
  let { status, orderId } = r;
  // leaving the shipping request it was reserved for when it arrived
  if (status === 'reserved' && orderId && orderId === r.forOrderId && orderId !== order?.id) { status = 'in_stock'; orderId = null; }
  if (order?.type === 'shipping' && status === 'in_stock' && !orderId) { status = 'reserved'; orderId = order.id; }
  await tx.update(wr).set({ forOrderId: order?.id ?? null, status, orderId }).where(eq(wr.id, r.id));
}

/** Staff links a receipt to the order it was expected for (orderId null = no order). */
export async function setReceiptOrder(staffId: string, id: string, orderId: string | null): Promise<Result<{ customerId: string; orderIds: string[] }>> {
  const r = await warehouseRepo.byId(id);
  if (!r) return err('notFound');
  if (r.status === 'shipped') return err('shipped');
  const order = orderId ? await opsRepo.order(orderId) : null;
  if (orderId && (!order || order.customerId !== r.customerId)) return err('order');
  const db = await getDb();
  await db.transaction(async (tx) => {
    await linkReceiptToOrder(tx, r, order);
    if (order) await purchaseReceived(tx, order.id, staffId, r.receiptNo);
    await staffAudit(tx, staffId, 'warehouse.for_order', 'warehouse_receipt', id, { from: r.forOrderId, to: orderId });
    if (order) await followWarehouse(tx, order.id, staffId, r.receiptNo);
    for (const o of new Set([r.forOrderId, r.orderId, orderId])) await syncIncompleteTask(tx, o, staffId);
    await syncArrival(tx, orderId, staffId);
  });
  return ok({ customerId: r.customerId, orderIds: [r.forOrderId, orderId].filter((x): x is string => !!x) });
}

/** Staff marks a receipt ok / short / damaged with an internal note. */
export async function setReceiptCondition(staffId: string, id: string, condition: string, conditionNote: string | null): Promise<Result<{ customerId: string }>> {
  const r = await warehouseRepo.byId(id);
  if (!r) return err('notFound');
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.update(wr).set({ condition, conditionNote }).where(eq(wr.id, id));
    await staffAudit(tx, staffId, 'warehouse.condition', 'warehouse_receipt', id, { from: r.condition, to: condition, note: conditionNote });
  });
  return ok({ customerId: r.customerId });
}

/** Serialize updates so simultaneous saves cannot enqueue the same mismatch twice. */
export async function setReceiptCheck(staffId: string, v: CheckInput): Promise<Result<{ customerId: string }>> {
  const set = { goodsMatch: v.goodsMatch, matchNote: v.goodsMatch === 'mismatch' ? v.matchNote ?? null : null, permits: v.permits };
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [r] = await tx.select({ customerId: wr.customerId, goodsMatch: wr.goodsMatch }).from(wr).where(eq(wr.id, v.id)).for('update');
    if (!r) return err('notFound');
    await tx.update(wr).set(set).where(eq(wr.id, v.id));
    if (v.goodsMatch === 'mismatch' && (r.goodsMatch !== 'mismatch' || await needsMismatchNotice(tx, v.id, r.customerId, v.customerReason))) {
      await receiptNotice(tx, v.id, staffId, 'warehouse.mismatch', v.customerReason);
    }
    await staffAudit(tx, staffId, 'warehouse.check', 'warehouse_receipt', v.id, { goodsMatch: set.goodsMatch, permits: set.permits, note: set.matchNote });
    return ok({ customerId: r.customerId });
  });
}

/** Replaces the item lines of a receipt. A line may point at a purchase item of the order the receipt belongs to. */
export async function saveReceiptLines(staffId: string, id: string, lines: LineInput[]): Promise<Result<{ customerId: string; orderId: string | null }>> {
  const r = await warehouseRepo.byId(id);
  if (!r) return err('notFound');
  const allowed = new Set(r.forOrderId ? (await opsRepo.purchaseItems(r.forOrderId)).map((i) => i.id) : []);
  if (lines.some((l) => l.purchaseItemId != null && !allowed.has(l.purchaseItemId))) return err('invalid');
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.delete(wl).where(eq(wl.receiptId, id));
    if (lines.length)
      await tx.insert(wl).values(lines.map((l) => ({ receiptId: id, purchaseItemId: l.purchaseItemId ?? null, name: l.name, qty: l.qty, condition: l.condition, note: l.note })));
    await staffAudit(tx, staffId, 'warehouse.lines', 'warehouse_receipt', id, { lines: lines.map((l) => ({ item: l.purchaseItemId ?? null, name: l.name, qty: l.qty, condition: l.condition })) });
    for (const o of new Set([r.forOrderId, r.orderId])) await syncIncompleteTask(tx, o, staffId);
  });
  return ok({ customerId: r.customerId, orderId: r.forOrderId });
}

/** Links freshly uploaded staff photos to the receipt (shown to the customer) and records the stage they were taken at. */
export async function addReceiptPhotos(staffId: string, id: string, kind: PhotoKind, photoIds: string[]): Promise<Result<{ customerId: string; added: number; sent: boolean }>> {
  const r = await warehouseRepo.byId(id);
  if (!r) return err('notFound');
  if (!photoIds.length) return err('photos');
  const db = await getDb();
  const { added, sent } = await db.transaction(async (tx) => {
    const linked = await tx.update(files).set({ refType: RECEIPT_REF, refId: id, kind: 'product', visibleToCustomer: 1 })
      .where(and(inArray(files.id, photoIds), eq(files.customerId, r.customerId), eq(files.uploadedBy, 'staff'), isNull(files.refId), isNull(files.orderId)))
      .returning({ id: files.id });
    if (linked.length) await tx.insert(wp).values(linked.map((f) => ({ fileId: f.id, receiptId: id, kind }))).onConflictDoNothing();
    await staffAudit(tx, staffId, 'warehouse.photos', 'warehouse_receipt', id, { kind, files: linked.map((f) => f.id) });
    // packing photos: the customer is told once per save (`result` carries the stage for the sentence)
    if (linked.length && kind !== 'received') await notify(tx, r.customerId, 'warehouse.packed', { receiptNo: r.receiptNo, receiptId: id, result: kind });
    return { added: linked.length, sent: linked.length > 0 && (await syncWaybill(tx, id, staffId)) };
  });
  return added ? ok({ customerId: r.customerId, added, sent }) : err('photos');
}

const dec = (n: number | undefined, digits: number) => (n == null ? null : n.toFixed(digits));

/** Staff fills in (or corrects) the waybill of a receipt. */
export async function saveWaybill(staffId: string, v: WaybillInput): Promise<Result<{ customerId: string; orderIds: (string | null)[]; sent: boolean }>> {
  const db = await getDb();
  return db.transaction(async (tx): Promise<Result<{ customerId: string; orderIds: (string | null)[]; sent: boolean }>> => {
    const [r] = await tx.select().from(wr).where(eq(wr.id, v.id)).for('update');
    if (!r) return err('notFound');
    const set = {
      shippingMark: v.shippingMark, mode: v.mode, pieces: v.pieces ?? null, contactPhone: v.contactPhone ?? null, cartonSizes: v.cartonSizes ?? null,
      description: v.description, cartons: v.cartons, weightKg: dec(v.weightKg, 2), cbm: dec(v.cbm, 3),
      ...(v.receivedOn && v.receivedOn !== ksaDay(r.receivedAt) ? { receivedAt: ksaNoon(v.receivedOn) } : {}),
    };
    await tx.update(wr).set({ ...set, waybillAt: r.waybillAt ?? new Date(), waybillBy: r.waybillBy ?? staffId }).where(eq(wr.id, r.id));
    // the totals of the batch it is grouped in follow the corrected numbers
    if (r.consolidationId) {
      const [t] = await tx.select({ c: sql<number>`sum(${wr.cartons})::int`, kg: sql<string>`coalesce(sum(${wr.weightKg}), 0)::text`, cbm: sql<string>`coalesce(sum(${wr.cbm}), 0)::text` }).from(wr).where(eq(wr.consolidationId, r.consolidationId));
      await tx.update(wc).set({ totalCartons: t.c, totalWeightKg: t.kg, totalCbm: t.cbm }).where(eq(wc.id, r.consolidationId));
    }
    await staffAudit(tx, staffId, 'warehouse.waybill', 'warehouse_receipt', r.id, { receiptNo: r.receiptNo, before: { cartons: r.cartons, weightKg: r.weightKg, cbm: r.cbm }, ...set });
    const orderIds = [...new Set([r.forOrderId, r.orderId])];
    for (const o of orderIds) await syncIncompleteTask(tx, o, staffId);
    return ok({ customerId: r.customerId, orderIds, sent: await syncWaybill(tx, r.id, staffId) });
  });
}

/** Ready-to-ship flag on the customer's in-warehouse receipts, with the date and who set it. */
export async function setReceiptsReady(staffId: string, customerId: string, ids: string[], ready: boolean): Promise<Result<{ n: number }>> {
  const db = await getDb();
  const n = await db.transaction(async (tx) => {
    const rows = await tx.update(wr).set(ready ? { readyAt: new Date(), readyBy: staffId } : { readyAt: null, readyBy: null })
      .where(and(inArray(wr.id, ids), eq(wr.customerId, customerId), ne(wr.status, 'shipped'))).returning({ id: wr.id });
    if (rows.length) await staffAudit(tx, staffId, ready ? 'warehouse.ready' : 'warehouse.not_ready', 'customer', customerId, { receipts: rows.map((x) => x.id) });
    return rows.length;
  });
  return n ? ok({ n }) : err('taken');
}

async function newBatchNo() {
  const yymm = new Date().toISOString().slice(2, 7).replace('-', '');
  for (let i = 0; i < 20; i++) {
    const no = `CB-${yymm}-${randomDigits(i < 10 ? 4 : 6)}`;
    if (!(await opsRepo.batchNoExists(no))) return no;
  }
  throw new Error('could not allocate a consolidation number');
}

/**
 * Groups two or more of the customer's in-warehouse receipts (possibly from different orders) into one consolidation batch.
 * No request from the customer is needed. Totals are computed from the receipts at this moment.
 */
export async function consolidateReceipts(staffId: string, customerId: string, ids: string[], note: string | null): Promise<Result<{ id: string; batchNo: string }>> {
  if (ids.length < 2) return err('two');
  const batchNo = await newBatchNo();
  const db = await getDb();
  try {
    const id = await db.transaction(async (tx) => {
      const rows = await tx.select().from(wr).where(and(inArray(wr.id, ids), eq(wr.customerId, customerId), ne(wr.status, 'shipped'), isNull(wr.consolidationId)));
      if (rows.length !== ids.length) throw new Error('taken');
      const [b] = await tx.insert(wc).values({
        batchNo, customerId, note, createdBy: staffId,
        totalCartons: rows.reduce((a, r) => a + r.cartons, 0),
        totalWeightKg: rows.reduce((a, r) => a + Number(r.weightKg ?? 0), 0).toFixed(2),
        totalCbm: rows.reduce((a, r) => a + Number(r.cbm ?? 0), 0).toFixed(3),
      }).returning({ id: wc.id });
      const upd = await tx.update(wr).set({ consolidationId: b.id }).where(and(inArray(wr.id, ids), isNull(wr.consolidationId))).returning({ id: wr.id });
      if (upd.length !== ids.length) throw new Error('taken');
      await staffAudit(tx, staffId, 'warehouse.consolidate', 'warehouse_consolidation', b.id, { batchNo, customerId, receipts: ids });
      return b.id;
    });
    return ok({ id, batchNo });
  } catch (e) {
    if (e instanceof Error && e.message === 'taken') return err('taken');
    throw e;
  }
}

/** Undoes an open batch: its receipts stay in the warehouse, ungrouped. */
export async function dissolveBatch(staffId: string, id: string): Promise<Result<{ customerId: string }>> {
  const b = await opsRepo.batch(id);
  if (!b) return err('notFound');
  if (b.status !== 'open') return err('shipped');
  const db = await getDb();
  await db.transaction(async (tx) => {
    const rows = await tx.update(wr).set({ consolidationId: null }).where(eq(wr.consolidationId, id)).returning({ id: wr.id });
    await tx.delete(wc).where(and(eq(wc.id, id), eq(wc.status, 'open')));
    await staffAudit(tx, staffId, 'warehouse.dissolve', 'warehouse_consolidation', id, { batchNo: b.batchNo, receipts: rows.map((x) => x.id) });
  });
  return ok({ customerId: b.customerId });
}

/** Staff ships an open batch with one of the customer's shipments that is not delivered yet (goods statement page). */
export async function shipBatch(staffId: string, batchId: string, shipmentId: number): Promise<Result<{ customerId: string; orderId: string }>> {
  const b = await opsRepo.batch(batchId);
  if (!b) return err('notFound');
  if (b.status !== 'open') return err('batchShipped');
  const db = await getDb();
  const orderId = await db.transaction(async (tx) => {
    const [sh] = await tx.select({ id: shipments.id, orderId: shipments.orderId }).from(shipments).innerJoin(orders, eq(orders.id, shipments.orderId))
      .where(and(eq(shipments.id, shipmentId), eq(orders.customerId, b.customerId), ne(shipments.stage, 'delivered'))).limit(1);
    if (!sh) return null;
    return (await markBatchShipped(tx, staffId, batchId, sh.id)) ? sh.orderId : '';
  });
  if (orderId === null) return err('shipment');
  if (!orderId) return err('batchShipped');
  return ok({ customerId: b.customerId, orderId });
}

/**
 * Inside the transaction that ships a batch (shipBatch): marks the batch shipped,
 * remembers the shipment, and moves the batch's receipts out of the warehouse.
 */
export async function markBatchShipped(tx: Tx, staffId: string, batchId: string, shipmentId: number | null) {
  const [b] = await tx.update(wc).set({ status: 'shipped', shipmentId }).where(and(eq(wc.id, batchId), eq(wc.status, 'open'))).returning({ id: wc.id });
  if (!b) return false;
  await tx.update(wr).set({ status: 'shipped' }).where(eq(wr.consolidationId, batchId));
  await followBatch(tx, batchId, shipmentId, staffId);
  await staffAudit(tx, staffId, 'warehouse.batch_shipped', 'warehouse_consolidation', batchId, { shipmentId });
  return true;
}
