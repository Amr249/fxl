import 'server-only';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { randomDigits } from '@/lib/crypto';
import { err, ok, type Result } from '@/lib/result';
import { audit } from '@/modules/notify';
import { purchaseReceived } from '@/modules/purchasing/service';
import { followWarehouse } from '@/modules/shipments/auto';
import { opsRepo } from './ops-repo';
import { linkReceiptToOrder, syncIncompleteTask } from './ops-service';
import { syncArrival, syncWaybill } from './waybill';
import { ksaDay, ksaNoon } from '@/modules/crm/dates';
import { warehouseRepo } from './repo';
import { receiptNotice } from './customer-notice';
import { RECEIPT_REF, type ReceiptInput } from './schema';

const { warehouseReceipts: wr, files } = schema;
type Db = Awaited<ReturnType<typeof getDb>>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

async function newReceiptNo() {
  const yymm = new Date().toISOString().slice(2, 7).replace('-', '');
  for (let i = 0; i < 20; i++) {
    const no = `WR-${yymm}-${randomDigits(i < 10 ? 4 : 6)}`;
    if (!(await warehouseRepo.receiptNoExists(no))) return no;
  }
  throw new Error('could not allocate a receipt number');
}

const dec = (n: number | undefined, digits: number) => (n == null ? null : n.toFixed(digits));

/**
 * Staff records goods received at the China warehouse: receipt row, photos linked (refType / refId, visible to the customer),
 * audit row and a customer notification, all in one transaction.
 */
export async function recordReceipt(staffId: string, v: ReceiptInput, photoIds: string[]): Promise<Result<{ id: string; receiptNo: string; sent: boolean }>> {
  const customer = await warehouseRepo.customer(v.customerId);
  if (!customer) return err('customer', undefined, 'customerId');
  const order = v.forOrderId ? await opsRepo.order(v.forOrderId) : null;
  if (v.forOrderId && (!order || order.customerId !== customer.id)) return err('order', undefined, 'forOrderId');
  const receiptNo = await newReceiptNo();
  const db = await getDb();
  const { id, sent } = await db.transaction(async (tx) => {
    const [row] = await tx.insert(wr).values({
      receiptNo, customerId: customer.id, supplierName: v.supplierName ?? null, courierTrackingNo: v.courierTrackingNo ?? null,
      description: v.description ?? null, cartons: v.cartons, weightKg: dec(v.weightKg, 2), cbm: dec(v.cbm, 3), condition: v.condition,
      goodsMatch: v.goodsMatch, matchNote: v.goodsMatch === 'mismatch' ? v.matchNote ?? null : null, permits: v.permits,
      notes: v.notes ?? null, createdBy: staffId, ...(v.receivedOn && v.receivedOn !== ksaDay(new Date()) ? { receivedAt: ksaNoon(v.receivedOn) } : {}),
      shippingMark: v.shippingMark ?? null, mode: v.mode, pieces: v.pieces ?? null, contactPhone: v.contactPhone ?? null, cartonSizes: v.cartonSizes ?? null,
      // everything the slip needs was filled in here: the waybill is ready
      ...(v.shippingMark && v.mode && v.description && v.cbm ? { waybillAt: new Date(), waybillBy: staffId } : {}),
    }).returning({ id: wr.id });
    if (photoIds.length)
      await tx.update(files).set({ refType: RECEIPT_REF, refId: row.id, kind: 'product', visibleToCustomer: 1 })
        .where(and(inArray(files.id, photoIds), eq(files.customerId, customer.id), eq(files.uploadedBy, 'staff'), isNull(files.refId), isNull(files.orderId)));
    if (order) await linkReceiptToOrder(tx, { id: row.id, status: 'in_stock', orderId: null, forOrderId: null }, order);
    if (order) await purchaseReceived(tx, order.id, staffId, receiptNo); // a purchase order's stage becomes 'received' (modules/purchasing)
    if (order) await syncIncompleteTask(tx, order.id, staffId); // fewer cartons than expected: one open task for the order
    await audit(tx, { actorType: 'staff', actorId: staffId, action: 'warehouse.received', entity: 'warehouse_receipt', entityId: row.id, diff: { receiptNo, cartons: v.cartons, condition: v.condition, goodsMatch: v.goodsMatch, permits: v.permits, forOrderId: order?.id ?? null } });
    // the order's shipment moves on and the customer gets its status messages; without one, the plain "goods arrived" message
    const moved = order ? await followWarehouse(tx, order.id, staffId, receiptNo) : false;
    if (order) await syncArrival(tx, order.id, staffId);
    const sent = await syncWaybill(tx, row.id, staffId); // waybill and photos: sent to the customer now, else a task for what is missing
    if (v.goodsMatch === 'mismatch') await receiptNotice(tx, row.id, staffId, 'warehouse.mismatch', v.customerReason);
    else if (!moved && !sent) await receiptNotice(tx, row.id, staffId, 'warehouse.received');
    return { id: row.id, sent };
  });
  return ok({ id, receiptNo, sent });
}

/** true when every id is the customer's own receipt and still in stock (checked before creating a shipping request). */
export async function receiptsReservable(customerId: string, ids: string[]) {
  if (!ids.length) return true;
  const rows = await warehouseRepo.ownByIds(customerId, ids);
  return rows.length === ids.length && rows.every((r) => r.status === 'in_stock' && !r.orderId);
}

/** Inside the order transaction: reserve the receipts for the order. Throws (rolls back) if one was taken meanwhile. */
export async function reserveReceipts(tx: Tx, customerId: string, orderId: string, ids: string[]) {
  if (!ids.length) return;
  const r = await tx.update(wr).set({ status: 'reserved', orderId })
    .where(and(inArray(wr.id, ids), eq(wr.customerId, customerId), eq(wr.status, 'in_stock'), isNull(wr.orderId))).returning({ id: wr.id });
  if (r.length !== ids.length) throw new Error('warehouse receipts no longer in stock');
}

/** Inside a transaction: the order was cancelled, so its reserved receipts go back to stock. Shipped ones stay. */
export async function releaseReceipts(tx: Tx | Db, orderId: string) {
  await tx.update(wr).set({ status: 'in_stock', orderId: null }).where(and(eq(wr.orderId, orderId), eq(wr.status, 'reserved')));
}

/** Staff: reserved → shipped (goods left the warehouse with the order), or reserved → in_stock (released by hand). */
export async function staffSetReceiptStatus(staffId: string, id: string, to: 'shipped' | 'in_stock'): Promise<Result<null>> {
  const r = await warehouseRepo.byId(id);
  if (!r) return err('notFound');
  if (r.status !== 'reserved') return err('state');
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.update(wr).set(to === 'shipped' ? { status: 'shipped' } : { status: 'in_stock', orderId: null }).where(and(eq(wr.id, id), eq(wr.status, 'reserved')));
    await audit(tx, { actorType: 'staff', actorId: staffId, action: `warehouse.${to}`, entity: 'warehouse_receipt', entityId: id, diff: { from: r.status, to, orderId: r.orderId } });
    if (to === 'shipped') await followWarehouse(tx, r.orderId ?? r.forOrderId, staffId);
  });
  return ok(null);
}
