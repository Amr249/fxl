import 'server-only';
import { and, desc, eq, sql } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { notify } from '@/modules/notify';
import { expectedCbm, receivedCbm } from './repo';

type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>['transaction']>[0]>[0];
const { warehouseReceipts: wr, orders, notifications } = schema;

/** Explicit customer-safe snapshot. Internal check, condition and staff notes stay private. */
export async function receiptNotice(tx: Tx, receiptId: string, staffId: string,
  event: 'warehouse.received' | 'warehouse.waybill' | 'warehouse.mismatch', reason?: string) {
  const [r] = await tx.select({
    receiptId: wr.id, customerId: wr.customerId, receiptNo: wr.receiptNo, supplier: wr.supplierName,
    cartons: wr.cartons, weightKg: wr.weightKg, cbm: wr.cbm, receivedAt: wr.receivedAt,
    condition: wr.condition, goodsMatch: wr.goodsMatch, expectedCbm, receivedCbm,
    orderNo: orders.orderNo, orderId: orders.id,
  }).from(wr).leftJoin(orders, and(eq(orders.id, sql`coalesce(${wr.forOrderId}, ${wr.orderId})`),
    eq(orders.customerId, wr.customerId))).where(eq(wr.id, receiptId));
  if (!r) return;
  const { customerId, ...snapshot } = r;
  await notify(tx, customerId, event, {
    ...snapshot, receivedAt: r.receivedAt.toISOString(),
    ...(event === 'warehouse.mismatch' && reason ? { customerReason: reason } : {}),
  }, { by: staffId });
}

/** The caller locks the receipt. Old records without a customer alert can be notified on first save. */
export async function needsMismatchNotice(tx: Tx, receiptId: string, customerId: string, reason?: string) {
  const [last] = await tx.select({ reason: sql<string | null>`${notifications.payload}->>'customerReason'` })
    .from(notifications).where(and(eq(notifications.customerId, customerId),
      eq(notifications.type, 'warehouse.mismatch'), sql`${notifications.payload}->>'receiptId' = ${receiptId}`))
    .orderBy(desc(notifications.id)).limit(1);
  return !last || (!!reason && last.reason !== reason);
}
