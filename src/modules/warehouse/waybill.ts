import 'server-only';
import { and, eq, inArray, isNull, ne, or } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { ksaDay } from '@/modules/crm/dates';
import { notify } from '@/modules/notify';
import { pushStaff } from '@/modules/notify/staff-inbox';
import { RECEIPT_REF } from './schema';

// The warehouse waybill ("bolisa"): the slip FXL's China warehouse used to write by hand for goods that arrived. It is the
// receipt itself with the slip's extra fields; its number is the receipt number. Every arrival needs the waybill and photos
// of the goods. Until both are there one open task stays with an employee; when both are, the customer is told once.
const { warehouseReceipts: wr, files, orders, shipments, staffTasks, staffUsers } = schema;
type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>['transaction']>[0]>[0];
const KIND = 'warehouse_waybill';

async function closeTasks(tx: Tx, title: string, by: string | null) {
  await tx.update(staffTasks).set({ status: 'done', doneAt: new Date(), doneBy: by }).where(and(eq(staffTasks.kind, KIND), eq(staffTasks.title, title), ne(staffTasks.status, 'done')));
}

/** One open task per title (a receipt number, or an order number while its goods have no receipt yet), for the first active employee of `who`. */
async function openTask(tx: Tx, title: string, who: (string | null | undefined)[], by: string | null, about: { customerId: string; orderId: string | null }) {
  const open = await tx.select({ id: staffTasks.id }).from(staffTasks).where(and(eq(staffTasks.kind, KIND), eq(staffTasks.title, title), ne(staffTasks.status, 'done'))).limit(1);
  if (open.length) return;
  const ids = [...new Set(who.filter((x): x is string => !!x))];
  if (!ids.length) return;
  const active = new Set((await tx.select({ id: staffUsers.id }).from(staffUsers).where(and(inArray(staffUsers.id, ids), eq(staffUsers.status, 'active')))).map((x) => x.id));
  const assigneeId = ids.find((x) => active.has(x));
  if (!assigneeId) return;
  const [t] = await tx.insert(staffTasks).values({ title, kind: KIND, assigneeId, createdBy: null, ...about, dueOn: ksaDay(new Date()) }).returning({ id: staffTasks.id });
  if (assigneeId !== by) await pushStaff(tx, [{ staffId: assigneeId, type: 'task.assigned', taskId: t.id }]);
}

/**
 * Call inside the transaction that recorded a receipt, its waybill or its photos. Opens or closes the receipt's task and, the
 * first time the waybill and at least one photo are both there, sends them to the customer. True when they were sent now.
 */
export async function syncWaybill(tx: Tx, receiptId: string, by: string): Promise<boolean> {
  const [r] = await tx.select().from(wr).where(eq(wr.id, receiptId)).for('update');
  if (!r || r.waybillSentAt) return false;
  const photo = await tx.select({ id: files.id }).from(files).where(and(eq(files.refType, RECEIPT_REF), eq(files.refId, r.id), eq(files.visibleToCustomer, 1), isNull(files.deletedAt))).limit(1);
  if (!r.waybillAt || !photo.length) {
    if (r.status !== 'shipped') await openTask(tx, r.receiptNo, [r.createdBy, by], by, { customerId: r.customerId, orderId: r.forOrderId ?? r.orderId });
    return false;
  }
  await tx.update(wr).set({ waybillSentAt: new Date() }).where(eq(wr.id, r.id));
  await closeTasks(tx, r.receiptNo, by);
  await notify(tx, r.customerId, 'warehouse.waybill', { receiptNo: r.receiptNo, receiptId: r.id, cartons: r.cartons }, { by });
  return true;
}

/** A shipment moved to "at the warehouse" by hand: while no receipt was recorded for its order, a task asks for it. A receipt closes it. */
export async function syncArrival(tx: Tx, orderId: string | null | undefined, by: string | null) {
  if (!orderId) return;
  const [o] = await tx.select({ orderNo: orders.orderNo, customerId: orders.customerId, assignedStaffId: orders.assignedStaffId }).from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!o) return;
  const has = await tx.select({ id: wr.id }).from(wr).where(or(eq(wr.forOrderId, orderId), eq(wr.orderId, orderId))).limit(1);
  if (has.length) return closeTasks(tx, o.orderNo, by);
  const at = await tx.select({ id: shipments.id }).from(shipments).where(and(eq(shipments.orderId, orderId), eq(shipments.stage, 'warehouse'))).limit(1);
  if (at.length) await openTask(tx, o.orderNo, [o.assignedStaffId, by], by, { customerId: o.customerId, orderId });
}
