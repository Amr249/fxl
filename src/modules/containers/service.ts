import 'server-only';
import { notifyAssigned } from '@/modules/notify/staff-inbox';
import { and, asc, eq, inArray, isNull, ne, or } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { err, ok, type Result } from '@/lib/result';
import { ksaDay, ksaNoon } from '@/modules/crm/dates';
import { audit } from '@/modules/notify';
import { FlowError, type Tx } from '@/modules/quotes/service';
import { addEventTx } from '@/modules/shipments/service';
import { stageIndex, type ShipmentStage } from '@/modules/shipments/stages';
import { containerTrackingNo, DEFAULT_STAGE, hasDeparted, type ContainerType } from './rules';

const { containers, containerEvents, shipments, orders, customers, shippingDetails, staffTasks } = s;

async function run<T>(fn: (tx: Tx) => Promise<T>): Promise<Result<T>> {
  const db = await getDb();
  try {
    return ok(await db.transaction(fn));
  } catch (e) {
    if (e instanceof FlowError) return err(e.code);
    // unique violation on containers.number (two people saving the same number at once)
    if (/containers_number_unique|duplicate key/i.test(String((e as { message?: string })?.message ?? '') + String((e as { cause?: { message?: string } })?.cause?.message ?? ''))) return err('duplicate');
    console.error('[containers]', e);
    return err('generic');
  }
}

/**
 * Keeps the container's preparation task in step with the container. Call it inside the transaction that changed it.
 * A container with a preparation deadline that has not departed has one open task of kind 'container_prep'
 * (title = the container number, shown as "Prepare container <number>"; due on the deadline; assignee = who created the container).
 * The task is closed when the container departs or the deadline is removed. `fresh` = a new container or a new deadline:
 * only then is a task opened, so one the employee already closed by hand is not reopened by an unrelated edit.
 */
export async function syncPrepTask(tx: Tx, c: { number: string; prepDeadlineOn: string | null; status: string; createdBy: string | null }, o: { fresh: boolean; oldNumber?: string; by: string | null }) {
  const numbers = [...new Set([c.number, o.oldNumber ?? c.number])];
  const open = await tx.select({ id: staffTasks.id, title: staffTasks.title, assigneeId: staffTasks.assigneeId, dueOn: staffTasks.dueOn }).from(staffTasks)
    .where(and(eq(staffTasks.kind, 'container_prep'), ne(staffTasks.status, 'done'), inArray(staffTasks.title, numbers))).orderBy(asc(staffTasks.createdAt));
  const want = c.prepDeadlineOn && c.createdBy && !hasDeparted(c.status) ? { title: c.number, assigneeId: c.createdBy, dueOn: c.prepDeadlineOn } : null;
  const keep = want ? open[0] : undefined;
  const close = open.filter((t) => t !== keep).map((t) => t.id);
  if (close.length) await tx.update(staffTasks).set({ status: 'done', doneAt: new Date(), doneBy: o.by }).where(inArray(staffTasks.id, close));
  if (!want) return;
  if (!keep) {
    if (o.fresh) await notifyAssigned(tx, await tx.insert(staffTasks).values({ ...want, kind: 'container_prep' }).returning({ id: staffTasks.id, assigneeId: staffTasks.assigneeId }));
  } else if (keep.title !== want.title || keep.assigneeId !== want.assigneeId || keep.dueOn !== want.dueOn) {
    await tx.update(staffTasks).set(want).where(eq(staffTasks.id, keep.id));
    if (keep.assigneeId !== want.assigneeId) await notifyAssigned(tx, [{ id: keep.id, assigneeId: want.assigneeId }]);
  }
}

export type ContainerInput = {
  number: string; carrier: string | null; type: ContainerType; loadingPortId: number | null; arrivalPortId: number | null; voyage: string | null;
  departureOn: string | null; etaOn: string | null; prepDeadlineOn: string | null; note: string | null;
};

/** Creates a container, or changes its card. A changed number is carried to the linked shipments (container number and customer tracking number). */
export async function saveContainer(staffId: string, id: string | null, v: ContainerInput): Promise<Result<{ id: string }>> {
  return run(async (tx) => {
    const [same] = await tx.select({ id: containers.id }).from(containers).where(and(eq(containers.number, v.number), id ? ne(containers.id, id) : undefined)).limit(1);
    if (same) throw new FlowError('duplicate');
    if (!id) {
      const [c] = await tx.insert(containers).values({ ...v, status: DEFAULT_STAGE, createdBy: staffId }).returning();
      await syncPrepTask(tx, c, { fresh: true, by: staffId });
      await audit(tx, { actorType: 'staff', actorId: staffId, action: 'container.create', entity: 'container', entityId: c.id, diff: v });
      return { id: c.id };
    }
    const [cur] = await tx.select().from(containers).where(eq(containers.id, id)).limit(1).for('update');
    if (!cur) throw new FlowError('notFound');
    const [c] = await tx.update(containers).set(v).where(eq(containers.id, id)).returning();
    if (cur.number !== c.number) {
      const linked = await tx.select({ id: shipments.id, containerNo: shipments.containerNo, phone: customers.phone }).from(shipments)
        .innerJoin(orders, eq(orders.id, shipments.orderId)).innerJoin(customers, eq(customers.id, orders.customerId)).where(eq(shipments.containerId, id));
      for (const sh of linked)
        await tx.update(shipments).set({ containerTracking: containerTrackingNo(c.number, sh.phone), ...(sh.containerNo === cur.number || !sh.containerNo ? { containerNo: c.number } : {}) }).where(eq(shipments.id, sh.id));
    }
    await syncPrepTask(tx, c, { fresh: cur.prepDeadlineOn !== c.prepDeadlineOn, oldNumber: cur.number, by: staffId });
    await audit(tx, { actorType: 'staff', actorId: staffId, action: 'container.update', entity: 'container', entityId: id, diff: { ...v, from: { number: cur.number, prepDeadlineOn: cur.prepDeadlineOn, etaOn: cur.etaOn } } });
    return { id };
  });
}

/** Puts a sea shipment that is in no container into this one and gives it the customer's container tracking number. */
export async function linkShipment(staffId: string, containerId: string, shipmentId: number): Promise<Result<{ orderId: string }>> {
  return run(async (tx) => {
    const [c] = await tx.select({ id: containers.id, number: containers.number }).from(containers).where(eq(containers.id, containerId)).limit(1);
    if (!c) throw new FlowError('notFound');
    const [sh] = await tx.select({ id: shipments.id, orderId: orders.id, phone: customers.phone }).from(shipments)
      .innerJoin(orders, eq(orders.id, shipments.orderId)).innerJoin(customers, eq(customers.id, orders.customerId))
      .leftJoin(shippingDetails, eq(shippingDetails.orderId, orders.id))
      .where(and(eq(shipments.id, shipmentId), isNull(shipments.containerId), ne(shipments.stage, 'delivered'),
        or(eq(shipments.mode, 'sea'), and(isNull(shipments.mode), eq(shippingDetails.mode, 'sea'))))).limit(1);
    if (!sh) throw new FlowError('taken');
    const tracking = containerTrackingNo(c.number, sh.phone);
    // the "is null" guard again: two employees adding the same shipment to two containers at once
    const done = await tx.update(shipments).set({ containerId, containerTracking: tracking, containerNo: c.number })
      .where(and(eq(shipments.id, shipmentId), isNull(shipments.containerId))).returning({ id: shipments.id });
    if (!done.length) throw new FlowError('taken');
    await audit(tx, { actorType: 'staff', actorId: staffId, action: 'container.link', entity: 'container', entityId: containerId, diff: { shipmentId, containerTracking: tracking } });
    return { orderId: sh.orderId };
  });
}

/** Takes a shipment out of the container: its customer tracking number goes, and the container number if it was this container's. */
export async function unlinkShipment(staffId: string, containerId: string, shipmentId: number): Promise<Result<{ orderId: string }>> {
  return run(async (tx) => {
    const [c] = await tx.select({ number: containers.number }).from(containers).where(eq(containers.id, containerId)).limit(1);
    const [sh] = await tx.select({ id: shipments.id, orderId: shipments.orderId, containerNo: shipments.containerNo }).from(shipments)
      .where(and(eq(shipments.id, shipmentId), eq(shipments.containerId, containerId))).limit(1);
    if (!c || !sh) throw new FlowError('notFound');
    await tx.update(shipments).set({ containerId: null, containerTracking: null, ...(sh.containerNo === c.number ? { containerNo: null } : {}) }).where(eq(shipments.id, shipmentId));
    await audit(tx, { actorType: 'staff', actorId: staffId, action: 'container.unlink', entity: 'container', entityId: containerId, diff: { shipmentId } });
    return { orderId: sh.orderId };
  });
}

/**
 * Deletes a container that has not departed. Its shipments are taken out first (customer tracking number cleared, and the
 * container number where it was this container's), its open preparation task is closed, and its update history goes with it.
 */
export async function deleteContainer(staffId: string, id: string): Promise<Result<{ shipments: number }>> {
  return run(async (tx) => {
    const [c] = await tx.select().from(containers).where(eq(containers.id, id)).limit(1).for('update');
    if (!c) throw new FlowError('notFound');
    if (hasDeparted(c.status)) throw new FlowError('departed');
    await tx.update(shipments).set({ containerNo: null }).where(and(eq(shipments.containerId, id), eq(shipments.containerNo, c.number)));
    const freed = await tx.update(shipments).set({ containerId: null, containerTracking: null }).where(eq(shipments.containerId, id)).returning({ id: shipments.id });
    await syncPrepTask(tx, { ...c, prepDeadlineOn: null }, { fresh: false, by: staffId }); // no deadline = the open task is closed
    await audit(tx, { actorType: 'staff', actorId: staffId, action: 'container.delete', entity: 'container', entityId: id, diff: { number: c.number, status: c.status, shipments: freed.map((sh) => sh.id) } });
    await tx.delete(containers).where(eq(containers.id, id));
    return { shipments: freed.length };
  });
}

/**
 * One-click status update. In one transaction: the container moves to `stage`, and every linked shipment that is before
 * that stage gets a tracking event through the shipments service (addEventTx), so its events are written, its customer is
 * notified and a delivered shipment completes its order exactly as when staff update one shipment. Shipments already at or
 * past the stage are skipped. A new ETA is written to the container and to all its shipments.
 */
export async function updateContainerStatus(staffId: string, containerId: string, v: { stage: ShipmentStage; note: string | null; etaOn: string | null }): Promise<Result<{ moved: number; notified: number }>> {
  return run(async (tx) => {
    const [c] = await tx.select().from(containers).where(eq(containers.id, containerId)).limit(1).for('update');
    if (!c) throw new FlowError('notFound');
    if (c.status === v.stage && (!v.etaOn || v.etaOn === c.etaOn) && !v.note) throw new FlowError('stage');
    const linked = await tx.select({ id: shipments.id, stage: shipments.stage, customerId: orders.customerId }).from(shipments)
      .innerJoin(orders, eq(orders.id, shipments.orderId)).where(eq(shipments.containerId, containerId)).orderBy(asc(shipments.id));
    const to = stageIndex(v.stage);
    const move = linked.filter((sh) => stageIndex(sh.stage) < to);
    const now = new Date();
    // the ETA first, so anything the stage change triggers already sees the new date
    if (v.etaOn && linked.length) await tx.update(shipments).set({ eta: ksaNoon(v.etaOn) }).where(eq(shipments.containerId, containerId));
    for (const sh of move)
      await addEventTx(tx, sh.id, { stage: v.stage, location: null, note: v.note, occurredAt: now }, { actor: 'staff', actorId: staffId, source: 'manual' });
    const notified = new Set(move.map((sh) => sh.customerId)).size;
    const departing = !hasDeparted(c.status) && hasDeparted(v.stage);
    const [next] = await tx.update(containers).set({
      status: v.stage, ...(v.etaOn ? { etaOn: v.etaOn } : {}), ...(departing && !c.departureOn ? { departureOn: ksaDay(now) } : {}),
    }).where(eq(containers.id, containerId)).returning();
    await tx.insert(containerEvents).values({ containerId, stage: v.stage, note: v.note, etaOn: v.etaOn, shipmentsMoved: move.length, customersNotified: notified, createdBy: staffId });
    // departed: the preparation task closes; moved back before departure: it opens again
    await syncPrepTask(tx, next, { fresh: hasDeparted(c.status) && !hasDeparted(v.stage), by: staffId });
    await audit(tx, { actorType: 'staff', actorId: staffId, action: 'container.status', entity: 'container', entityId: containerId, diff: { from: c.status, to: v.stage, note: v.note, etaOn: v.etaOn, shipments: move.map((sh) => sh.id), notified } });
    return { moved: move.length, notified };
  });
}
