import 'server-only';
import { desc, eq } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { randomDigits } from '@/lib/crypto';
import { err, ok, type Result } from '@/lib/result';
import { audit, notify } from '@/modules/notify';
import { FlowError, moveOrder, type Tx } from '@/modules/quotes/service';
import { getTrackingProvider } from './provider';
import { shipmentsRepo } from './repo';
import type { ShipmentMode, ShipmentStage } from './stages';

async function newTrackingNo() {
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

/** Staff creates the shipment of an accepted / processing order. An accepted order moves to processing. */
export async function createShipment(staffId: string, orderId: string, v: NewShipment): Promise<Result<{ id: number; trackingNo: string }>> {
  const db = await getDb();
  const [o] = await db.select().from(s.orders).where(eq(s.orders.id, orderId)).limit(1);
  if (!o) return err('notFound');
  if (o.status !== 'accepted' && o.status !== 'processing') return err('order');
  const trackingNo = await newTrackingNo();
  const provider = getTrackingProvider();
  return run(async (tx) => {
    const [sh] = await tx.insert(s.shipments).values({
      orderId, trackingNo, mode: v.mode, carrier: v.carrier, containerNo: v.containerNo, blNo: v.blNo, eta: v.eta,
      cbm: v.cbm == null ? null : v.cbm.toFixed(3), weightKg: v.weightKg == null ? null : v.weightKg.toFixed(2), trackingUrl: v.trackingUrl, stage: v.stage,
    }).returning();
    await tx.insert(s.shipmentEvents).values({ shipmentId: sh.id, stage: v.stage, location: v.location, source: 'manual' });
    const ref = await provider.register({ ...sh });
    if (ref) await tx.update(s.shipments).set({ providerRef: ref }).where(eq(s.shipments.id, sh.id));
    if (o.status === 'accepted') await moveOrder(tx, { orderId, from: 'accepted', to: 'processing', actor: 'staff', actorId: staffId });
    await notify(tx, o.customerId, 'shipment.stage', { orderId, orderNo: o.orderNo, shipmentId: sh.id, trackingNo, stage: v.stage, location: v.location });
    await audit(tx, { actorType: 'staff', actorId: staffId, action: 'shipment.create', entity: 'shipment', entityId: String(sh.id), diff: { orderId, trackingNo, ...v } });
    return { id: sh.id, trackingNo };
  });
}

export type NewEvent = { stage: ShipmentStage; location: string | null; note: string | null; occurredAt: Date };

/**
 * Adds a tracking event (staff or a tracking API). The shipment's stage follows its latest event; the customer is told.
 * When the shipment is delivered and the order is processing, the order completes (system actor).
 */
async function addEventTx(tx: Tx, shipmentId: number, e: NewEvent, by: { actor: 'staff' | 'system'; actorId?: string | null; source: 'manual' | 'api' }) {
  const [sh] = await tx.select({ shipment: s.shipments, order: s.orders }).from(s.shipments)
    .innerJoin(s.orders, eq(s.orders.id, s.shipments.orderId)).where(eq(s.shipments.id, shipmentId)).limit(1);
  if (!sh) throw new FlowError('notFound');
  await tx.insert(s.shipmentEvents).values({ shipmentId, stage: e.stage, location: e.location, note: e.note, source: by.source, occurredAt: e.occurredAt });
  const [latest] = await tx.select({ stage: s.shipmentEvents.stage }).from(s.shipmentEvents)
    .where(eq(s.shipmentEvents.shipmentId, shipmentId)).orderBy(desc(s.shipmentEvents.occurredAt), desc(s.shipmentEvents.id)).limit(1);
  const stage = latest?.stage ?? e.stage;
  if (stage !== sh.shipment.stage) await tx.update(s.shipments).set({ stage }).where(eq(s.shipments.id, shipmentId));
  const o = sh.order;
  await notify(tx, o.customerId, 'shipment.stage', { orderId: o.id, orderNo: o.orderNo, shipmentId, trackingNo: sh.shipment.trackingNo, stage: e.stage, location: e.location, note: e.note });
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
