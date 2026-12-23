import 'server-only';
import { and, desc, eq } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { audit, notify } from '@/modules/notify';
import { cbmState, expectedCbm, receivedCbm } from './repo';

const { auditLog, orders, warehouseReceipts: wr } = schema;
type Db = Awaited<ReturnType<typeof getDb>>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Review = { orderId: string; receiptId: string; expected: number; received: number };

// The comparison covers the entire order, even when opened from different receipts.
export async function reviewedVolume(orderId: string, connection?: Db | Tx) {
  const db = connection ?? await getDb();
  const [last] = await db.select({ diff: auditLog.diff }).from(auditLog)
    .where(and(eq(auditLog.entity, 'order'), eq(auditLog.entityId, orderId), eq(auditLog.action, 'warehouse.cbm_check')))
    .orderBy(desc(auditLog.id)).limit(1);
  return last?.diff as Pick<Review, 'expected' | 'received'> | undefined;
}

export async function confirmVolume(staffId: string, input: Review) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    // Serialize confirmations for one order. Never trust a direction or amount posted by the browser.
    const [order] = await tx.select({ no: orders.orderNo, customerId: orders.customerId }).from(orders)
      .where(eq(orders.id, input.orderId)).for('update');
    if (!order) return null;
    const [r] = await tx.select({ expected: expectedCbm, received: receivedCbm, forOrderId: wr.forOrderId, orderId: wr.orderId })
      .from(wr).where(and(eq(wr.id, input.receiptId), eq(wr.customerId, order.customerId)));
    if (!r || (r.forOrderId ?? r.orderId) !== input.orderId || r.expected !== input.expected || r.received !== input.received) return null;
    const last = await reviewedVolume(input.orderId, tx);
    const result = cbmState(r.received, r.expected);
    if (last?.expected !== r.expected || last.received !== r.received) {
      const difference = Math.abs(Math.round(r.received * 1000) - Math.round(r.expected * 1000)) / 1000;
      await audit(tx, { actorType: 'staff', actorId: staffId, entity: 'order', entityId: input.orderId,
        action: 'warehouse.cbm_check', diff: { ...input, result, difference } });
      if (result !== 'full') {
        await notify(tx, order.customerId, 'warehouse.cbm_difference', {
          orderId: input.orderId, orderNo: order.no, result, expected: r.expected, received: r.received, difference,
        });
      }
    }
    return { customerId: order.customerId, result };
  });
}
