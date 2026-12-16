import 'server-only';
import { and, eq, or } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { lclOrder, missingDocs } from '@/modules/orders/docs-repo';
import { shipmentDocsFor } from '@/modules/orders/required-docs';
import type { Tx } from '@/modules/quotes/service';
import { addEventTx, insertShipment, newTrackingNo, warehouseStage } from './service';
import { isMode, stageIndex, stageNow, type ShipmentStage } from './stages';

// Shipments that open and move by themselves: opened when the customer has paid, moved by what happens in the China warehouse.

/**
 * Opens the shipment of a shipping request once work on it has started: the invoice is paid (the order is then `processing`)
 * or a credit sale was approved, the four documents are there, and it has no shipment yet. Call it after the change that may
 * have completed the last condition. It never throws: what the caller saved stands even if the shipment cannot be opened.
 */
export async function openShipmentIfReady(orderId: string | null | undefined) {
  if (!orderId) return;
  try {
    const db = await getDb();
    const [o] = await db.select({ type: s.orders.type, status: s.orders.status }).from(s.orders).where(eq(s.orders.id, orderId)).limit(1);
    if (!o || o.type !== 'shipping' || (o.status !== 'processing' && o.status !== 'accepted')) return;
    const trackingNo = await newTrackingNo();
    await db.transaction(async (tx) => {
      // the lock: a payment and an upload saved at the same moment open one shipment, not two
      const [order] = await tx.select().from(s.orders).where(eq(s.orders.id, orderId)).limit(1).for('update');
      if (!order || (order.status !== 'processing' && order.status !== 'accepted')) return;
      if (order.status === 'accepted') {
        const credit = await tx.select({ id: s.approvalRequests.id }).from(s.approvalRequests)
          .where(and(eq(s.approvalRequests.orderId, orderId), eq(s.approvalRequests.kind, 'credit_sale'), eq(s.approvalRequests.status, 'approved'))).limit(1);
        if (!credit.length) return;
      }
      const has = await tx.select({ id: s.shipments.id }).from(s.shipments).where(eq(s.shipments.orderId, orderId)).limit(1);
      if (has.length || (await missingDocs(orderId, shipmentDocsFor(await lclOrder(orderId, tx)), tx)).length) return;
      const [ship] = await tx.select({ mode: s.shippingDetails.mode }).from(s.shippingDetails).where(eq(s.shippingDetails.orderId, orderId)).limit(1);
      const [list] = await tx.select({ cbm: s.packingLists.totalCbm, kg: s.packingLists.totalKg }).from(s.packingLists).where(eq(s.packingLists.orderId, orderId)).limit(1);
      await insertShipment(tx, null, order, trackingNo, {
        mode: isMode(ship?.mode) ? ship.mode : 'sea', carrier: null, containerNo: null, blNo: null, eta: null,
        cbm: Number(list?.cbm) || null, weightKg: Number(list?.kg) || null, trackingUrl: null, stage: 'awaiting', location: null,
      });
    });
  } catch (e) {
    console.error('[shipments] could not open the shipment of order', orderId, e);
  }
}

/** Moves one shipment through `stages`, skipping those it has already reached. Each step is recorded and told to the customer. */
async function advance(tx: Tx, sh: { id: number; stage: string }, stages: ShipmentStage[], staffId: string, note: string | null) {
  const todo = stages.filter((x) => stageIndex(x) > stageIndex(stageNow(sh.stage)));
  for (const stage of todo)
    await addEventTx(tx, sh.id, { stage, location: null, note, occurredAt: new Date() }, { actor: 'staff', actorId: staffId, source: 'api' });
  return todo.length > 0;
}

/**
 * After goods of an order were received, reserved or shipped in the warehouse: its shipment follows. Only when the order has
 * exactly one undelivered shipment (with several, staff say which one moved). True when the shipment moved.
 */
export async function followWarehouse(tx: Tx, orderId: string | null | undefined, staffId: string, note: string | null = null) {
  if (!orderId) return false;
  const target = await warehouseStage(tx, orderId);
  if (target === 'awaiting') return false;
  const open = (await tx.select({ id: s.shipments.id, stage: s.shipments.stage }).from(s.shipments).where(eq(s.shipments.orderId, orderId))).filter((x) => x.stage !== 'delivered');
  if (open.length !== 1) return false;
  // goods that arrive for a shipping request are reserved for it in the same step: both stages are recorded
  return advance(tx, open[0], target === 'reserved' ? ['warehouse', 'reserved'] : [target], staffId, note);
}

/** A consolidation batch left the warehouse: the shipment it went with, and the orders of its receipts. */
export async function followBatch(tx: Tx, batchId: string, shipmentId: number | null, staffId: string) {
  if (shipmentId != null) {
    const [sh] = await tx.select({ id: s.shipments.id, stage: s.shipments.stage }).from(s.shipments).where(eq(s.shipments.id, shipmentId)).limit(1);
    if (sh) await advance(tx, sh, ['shipped'], staffId, null);
  }
  const rows = await tx.select({ a: s.warehouseReceipts.orderId, b: s.warehouseReceipts.forOrderId }).from(s.warehouseReceipts).where(eq(s.warehouseReceipts.consolidationId, batchId));
  for (const id of new Set(rows.map((r) => r.a ?? r.b))) await followWarehouse(tx, id, staffId);
}
