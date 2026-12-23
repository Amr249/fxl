import 'server-only';
import { desc, eq, or } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { randomDigits } from '@/lib/crypto';
import { err, ok, type Result } from '@/lib/result';
import { audit, notify } from '@/modules/notify';
import { syncArrival } from '@/modules/warehouse/waybill';
import { attachToOrder } from '@/modules/files/service';
import { lclOrder, missingDocs, unlinkedFileIds } from '@/modules/orders/docs-repo';
import { DOC_FIELD, needsShipmentDocs, SHIPMENT_DOCS, shipmentDocsFor } from '@/modules/orders/required-docs';
import { createQuickOrderTx, newOrderNo, type FileGroup } from '@/modules/orders/service';
import { ORDER_PREFIX, type OrderType } from '@/modules/orders/schema';
import { FlowError, moveOrder, type Tx } from '@/modules/quotes/service';
import { getTrackingProvider } from './provider';
import { shipmentsRepo } from './repo';
import { stageNow, type ShipmentMode, type ShipmentStage } from './stages';

export async function newTrackingNo() {
  for (let i = 0; i < 30; i++) {
    const no = `FXL-T-${randomDigits(i < 20 ? 5 : 7)}`;
    if (!(await shipmentsRepo.trackingNoExists(no))) return no;
  }
  throw new Error('could not allocate a tracking number');
}

async function run<T>(fn: (tx: Tx) => Promise<T>): Promise<Result<T>> {
  const db = await getDb();
  try {
    return ok(await db.transaction(fn));
  } catch (e) {
    if (e instanceof FlowError) return err(e.code);
    console.error('[shipments]', e);
    return err('generic');
  }
}

export type NewShipment = {
  mode: ShipmentMode; carrier: string | null; containerNo: string | null; blNo: string | null; eta: Date | null;
  cbm: number | null; weightKg: number | null; trackingUrl: string | null; stage: ShipmentStage; location: string | null;
};

/** Staff creates the shipment of an accepted / processing order, once the order has its required documents. An accepted order moves to processing. */
export async function createShipment(staffId: string, orderId: string, v: NewShipment): Promise<Result<{ id: number; trackingNo: string }>> {
  const db = await getDb();
  const [o] = await db.select().from(s.orders).where(eq(s.orders.id, orderId)).limit(1);
  if (!o) return err('notFound');
  if (o.status !== 'accepted' && o.status !== 'processing') return err('order');
  if (needsShipmentDocs(o.type) && (await missingDocs(o.id, shipmentDocsFor(await lclOrder(o.id)))).length) return err('docs');
  const trackingNo = await newTrackingNo();
  return run((tx) => insertShipment(tx, staffId, { id: o.id, orderNo: o.orderNo, customerId: o.customerId, status: o.status }, trackingNo, v));
}

/** The stage the order's goods have reached in the China warehouse; `awaiting` when none arrived. `shipped` only when all of them left. */
export async function warehouseStage(tx: Tx, orderId: string): Promise<ShipmentStage> {
  const rows = await tx.select({ status: s.warehouseReceipts.status }).from(s.warehouseReceipts)
    .where(or(eq(s.warehouseReceipts.orderId, orderId), eq(s.warehouseReceipts.forOrderId, orderId)));
  if (!rows.length) return 'awaiting';
  const has = (x: string) => rows.some((r) => r.status === x);
  return has('reserved') ? 'reserved' : has('in_stock') ? 'warehouse' : 'shipped';
}

/**
 * The shipment row, its first event, the customer's notification and the audit entry. An accepted order moves to processing.
 * A shipment opened as `awaiting` starts where its goods already are. `staffId` null: opened by the system (./auto.ts).
 */
export async function insertShipment(tx: Tx, staffId: string | null, o: { id: string; orderNo: string; customerId: string; status: string }, trackingNo: string, input: NewShipment, extra: Record<string, unknown> = {}) {
  const orderId = o.id;
  const v = input.stage === 'awaiting' ? { ...input, stage: await warehouseStage(tx, orderId) } : input;
  const actor = staffId ? 'staff' as const : 'system' as const;
  const provider = getTrackingProvider();
  {
    const [sh] = await tx.insert(s.shipments).values({
      createdByStaffId: staffId,
      orderId, trackingNo, mode: v.mode, carrier: v.carrier, containerNo: v.containerNo, blNo: v.blNo, eta: v.eta,
      cbm: v.cbm == null ? null : v.cbm.toFixed(3), weightKg: v.weightKg == null ? null : v.weightKg.toFixed(2), trackingUrl: v.trackingUrl, stage: v.stage,
    }).returning();
    await tx.insert(s.shipmentEvents).values({ shipmentId: sh.id, stage: v.stage, location: v.location, source: staffId ? 'manual' : 'api' });
    const ref = await provider.register({ ...sh });
    if (ref) await tx.update(s.shipments).set({ providerRef: ref }).where(eq(s.shipments.id, sh.id));
    if (o.status === 'accepted') await moveOrder(tx, { orderId, from: 'accepted', to: 'processing', actor, actorId: staffId });
    await notify(tx, o.customerId, 'shipment.stage', { orderId, orderNo: o.orderNo, shipmentId: sh.id, trackingNo, stage: v.stage, location: v.location, carrier: sh.carrier, containerNo: sh.containerNo, weightKg: sh.weightKg, cbm: sh.cbm, eta: sh.eta }, { by: staffId });
    await audit(tx, { actorType: actor, actorId: staffId, action: 'shipment.create', entity: 'shipment', entityId: String(sh.id), diff: { orderId, trackingNo, ...v, ...extra } });
    if (v.stage === 'warehouse') await syncArrival(tx, orderId, staffId);
    return { id: sh.id, trackingNo };
  }
}

export type QuickOrder = { type: OrderType; description: string; destCountry?: string | null; note: string; docs: FileGroup[] };

/**
 * Staff record a shipment for a customer who has no order that fits: a quick order (type and description, already in
 * processing) and its shipment are written together, so a shipment never exists without an order, nor the order without it.
 */
export async function createShipmentWithQuickOrder(staffId: string, customerId: string, q: QuickOrder, v: NewShipment): Promise<Result<{ id: number; trackingNo: string; orderId: string }>> {
  if (needsShipmentDocs(q.type)) {
    const real = await unlinkedFileIds(customerId, q.docs.flatMap((g) => g.ids));
    const lacking = SHIPMENT_DOCS.find((k) => !q.docs.some((g) => g.kind === k && g.ids.some((id) => real.has(id))));
    if (lacking) return err('docs', undefined, DOC_FIELD[lacking]);
  }
  const [orderNo, trackingNo] = await Promise.all([newOrderNo(ORDER_PREFIX[q.type]), newTrackingNo()]);
  const r = await run(async (tx) => {
    const orderId = await createQuickOrderTx(tx, {
      orderNo, customerId, staffId, type: q.type, description: q.description, note: q.note,
      mode: v.mode === 'sea' || v.mode === 'air' ? v.mode : null, destCountry: q.destCountry,
    });
    const sh = await insertShipment(tx, staffId, { id: orderId, orderNo, customerId, status: 'processing' }, trackingNo, v, { quickOrder: true });
    return { ...sh, orderId };
  });
  if (r.ok) for (const g of q.docs) await attachToOrder(g.ids, r.value.orderId, customerId, g.kind);
  return r;
}

/** `statusId`: an owner-added status under `stage` (see ./statuses.ts). The caller checks it belongs to the stage. */
export type NewEvent = { stage: ShipmentStage; location: string | null; note: string | null; occurredAt: Date; statusId?: number | null };

/**
 * Adds a tracking event (staff or a tracking API). The shipment's stage follows its latest event. The customer gets one message
 * per change of status: none for an event that only adds a note, or one dated before the latest.
 * When the shipment is delivered and the order is processing, the order completes (system actor).
 * Exported for changes that move several shipments in one transaction (a container's status update).
 */
export async function addEventTx(tx: Tx, shipmentId: number, e: NewEvent, by: { actor: 'staff' | 'system'; actorId?: string | null; source: 'manual' | 'api' }) {
  const [sh] = await tx.select({ shipment: s.shipments, order: s.orders }).from(s.shipments)
    .innerJoin(s.orders, eq(s.orders.id, s.shipments.orderId)).where(eq(s.shipments.id, shipmentId)).limit(1);
  if (!sh) throw new FlowError('notFound');
  const last = () => tx.select({ id: s.shipmentEvents.id, stage: s.shipmentEvents.stage, statusId: s.shipmentEvents.statusId }).from(s.shipmentEvents)
    .where(eq(s.shipmentEvents.shipmentId, shipmentId)).orderBy(desc(s.shipmentEvents.occurredAt), desc(s.shipmentEvents.id)).limit(1);
  const [before] = await last();
  const [added] = await tx.insert(s.shipmentEvents).values({ shipmentId, stage: e.stage, statusId: e.statusId ?? null, location: e.location, note: e.note, source: by.source, occurredAt: e.occurredAt }).returning({ id: s.shipmentEvents.id });
  const [latest] = await last();
  const stage = stageNow(latest?.stage ?? e.stage);
  if (stage !== sh.shipment.stage) await tx.update(s.shipments).set({ stage }).where(eq(s.shipments.id, shipmentId));
  const o = sh.order;
  const changed = latest?.id === added.id && (stage !== sh.shipment.stage || (e.statusId ?? null) !== (before?.statusId ?? null));
  if (changed) await notify(tx, o.customerId, 'shipment.stage', { orderId: o.id, orderNo: o.orderNo, shipmentId, trackingNo: sh.shipment.trackingNo, stage: e.stage, ...(e.statusId ? { statusId: e.statusId } : {}), location: e.location, note: e.note, carrier: sh.shipment.carrier, containerNo: sh.shipment.containerNo, weightKg: sh.shipment.weightKg, cbm: sh.shipment.cbm, eta: sh.shipment.eta }, { by: by.actorId });
  if (changed && stage === 'warehouse') await syncArrival(tx, o.id, by.actorId ?? null); // its goods need a receipt: waybill and photos
  if (by.actor === 'staff')
    await audit(tx, { actorType: 'staff', actorId: by.actorId, action: 'shipment.event', entity: 'shipment', entityId: String(shipmentId), diff: { ...e, occurredAt: e.occurredAt.toISOString(), from: sh.shipment.stage, to: stage } });
  if (stage === 'delivered' && o.status === 'processing') {
    await moveOrder(tx, { orderId: o.id, from: 'processing', to: 'completed', actor: 'system', note: sh.shipment.trackingNo });
    await notify(tx, o.customerId, 'order.status', { orderId: o.id, orderNo: o.orderNo, status: 'completed' });
    await audit(tx, { actorType: 'system', action: 'order.status', entity: 'order', entityId: o.id, diff: { from: 'processing', to: 'completed', reason: 'shipment.delivered', shipmentId } });
  }
  return { orderId: o.id, stage };
}

export async function addShipmentEvent(staffId: string, shipmentId: number, e: NewEvent): Promise<Result<{ orderId: string; stage: string }>> {
  // the form's time has no seconds: "now" must still come after an event the warehouse wrote earlier in this minute
  const now = new Date();
  if (e.occurredAt <= now && now.getTime() - e.occurredAt.getTime() < 60_000) e = { ...e, occurredAt: now };
  return run((tx) => addEventTx(tx, shipmentId, e, { actor: 'staff', actorId: staffId, source: 'manual' }));
}

/** Pulls new events from the tracking provider (none with the manual provider). Safe to call from a job. */
export async function syncShipment(shipmentId: number): Promise<Result<{ added: number }>> {
  const provider = getTrackingProvider();
  if (!provider.automatic) return ok({ added: 0 });
  const d = await shipmentsRepo.detail(shipmentId, null);
  if (!d) return err('notFound');
  const known = new Set(d.events.map((x) => `${x.stage}|${x.occurredAt.getTime()}`));
  const fresh = (await provider.fetchEvents(d.shipment)).filter((x) => !known.has(`${x.stage}|${x.occurredAt.getTime()}`));
  if (!fresh.length) return ok({ added: 0 });
  return run(async (tx) => {
    for (const e of fresh) await addEventTx(tx, shipmentId, e, { actor: 'system', source: 'api' });
    return { added: fresh.length };
  });
}
