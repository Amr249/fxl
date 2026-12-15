import 'server-only';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { err, ok, type Result } from '@/lib/result';
import { audit, notify } from '@/modules/notify';
import { canMovePurchase, canOverridePurchaseGate, canSeePurchasePrices, purchaseOrderActive } from './access';
import type { PurchaseStage } from './i18n';
import { purchasingRepo, type Tx } from './repo';

const { purchaseDetails, purchaseItems, purchaseStageHistory, orders } = schema;
type Me = { id: string; role: string };

/** Records the stage: the column, a history row, an audit row and the customer's notification. */
async function writeStage(tx: Tx, o: { id: string; orderNo: string; customerId: string; stage: string | null }, to: PurchaseStage, by: string | null, note: string | null, auto = false) {
  await tx.update(purchaseDetails).set({ purchaseStage: to }).where(eq(purchaseDetails.orderId, o.id));
  await tx.insert(purchaseStageHistory).values({ orderId: o.id, stage: to, by, note });
  await audit(tx, { actorType: by ? 'staff' : 'system', actorId: by, action: 'purchase.stage', entity: 'order', entityId: o.id, diff: { orderNo: o.orderNo, from: o.stage, to, note, auto: auto || undefined } });
  await notify(tx, o.customerId, 'purchase.stage', { orderId: o.id, orderNo: o.orderNo, result: to }, { by });
}

/**
 * Staff moves a purchase order to a stage, forward or back. Purchasing does not start (no stage at all) until the order's
 * invoice is paid and confirmed by the accountant, unless management opened the gate (overridePurchaseGate).
 */
export async function setPurchaseStage(me: Me, orderId: string, to: PurchaseStage, note: string | null): Promise<Result<null>> {
  if (!canMovePurchase(me)) return err('denied');
  const db = await getDb();
  return db.transaction(async (tx) => {
    const o = await purchasingRepo.order(orderId, tx);
    if (!o) return err('notFound');
    if (!purchaseOrderActive(o.status)) return err('state');
    if (!o.gateOverrideAt && !(await purchasingRepo.invoicePaid(orderId, tx))) return err('gate');
    if (o.stage === to) return err('same');
    await writeStage(tx, o, to, me.id, note);
    return ok(null);
  });
}

/** Management's explicit "start anyway": opens the gate for this order before the invoice is paid. Audited; the stage is then set as usual. */
export async function overridePurchaseGate(me: Me, orderId: string): Promise<Result<null>> {
  if (!canOverridePurchaseGate(me)) return err('denied');
  const db = await getDb();
  return db.transaction(async (tx) => {
    const o = await purchasingRepo.order(orderId, tx);
    if (!o) return err('notFound');
    if (!purchaseOrderActive(o.status)) return err('state');
    if (o.gateOverrideAt) return ok(null);
    await tx.update(purchaseDetails).set({ gateOverrideAt: new Date(), gateOverrideBy: me.id }).where(eq(purchaseDetails.orderId, orderId));
    await audit(tx, { actorType: 'staff', actorId: me.id, action: 'purchase.gate_override', entity: 'order', entityId: orderId, diff: { orderNo: o.orderNo, invoicePaid: false } });
    return ok(null);
  });
}

/**
 * Hook for the warehouse: call inside the transaction that records a warehouse receipt for an order. A purchase order
 * becomes 'received' (history, audit, customer notified); any other order, or one already received, is left alone.
 * The goods are physically there, so the payment gate is not checked.
 */
export async function purchaseReceived(tx: Tx, orderId: string | null | undefined, staffId: string | null, note: string | null = null) {
  if (!orderId) return;
  const o = await purchasingRepo.order(orderId, tx);
  if (!o || o.stage === 'received' || o.status === 'cancelled') return;
  await writeStage(tx, o, 'received', staffId, note, true);
}

export type PurchaseItemInput = { factoryName: string | null; productUrl: string | null; unitPrice?: number | null; priceCurrency?: string | null };

/** Factory and product link (management, operations); the price paid and its currency (management, the accountant). */
export async function savePurchaseItem(me: Me, itemId: number, v: PurchaseItemInput): Promise<Result<{ orderId: string }>> {
  const move = canMovePurchase(me);
  const prices = canSeePurchasePrices(me);
  if (!move && !prices) return err('denied');
  const db = await getDb();
  return db.transaction(async (tx) => {
    const it = await purchasingRepo.item(itemId, tx);
    if (!it) return err('notFound');
    const set: Partial<typeof purchaseItems.$inferInsert> = {};
    if (move) { set.factoryName = v.factoryName; set.productUrl = v.productUrl; }
    if (prices) { set.unitPrice = v.unitPrice == null ? null : v.unitPrice.toFixed(2); set.priceCurrency = v.unitPrice == null ? null : (v.priceCurrency ?? 'USD'); }
    await tx.update(purchaseItems).set(set).where(eq(purchaseItems.id, itemId));
    await tx.update(orders).set({ updatedAt: new Date() }).where(eq(orders.id, it.orderId));
    await audit(tx, {
      actorType: 'staff', actorId: me.id, action: 'purchase.item', entity: 'order', entityId: it.orderId,
      diff: { itemId, ...set, from: { ...(move ? { factoryName: it.factoryName, productUrl: it.productUrl } : {}), ...(prices ? { unitPrice: it.unitPrice, priceCurrency: it.priceCurrency } : {}) } },
    });
    return ok({ orderId: it.orderId });
  });
}
