import 'server-only';
import { eq, inArray } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { err, ok, type Result } from '@/lib/result';
import { audit } from '@/modules/notify';
import { orderProfit } from './profit';

// The accountant's review mark on the profit of an operation (FXL-58): one row per order in fin_profit_reviews,
// with the net profit seen at that moment so a later change of the figures can be pointed out.

const { finProfitReviews, staffUsers } = s;

export type ProfitReview = { orderId: string; reviewedBy: string; reviewer: string | null; reviewedAt: Date; note: string | null; netUsd: number };

/** True when the net profit moved by more than a cent since the review. */
export const reviewChanged = (r: Pick<ProfitReview, 'netUsd'>, netUsd: number) => Math.abs(netUsd - r.netUsd) > 0.01;

/** Review marks of the given orders, by order id. */
export async function profitReviews(orderIds: string[]): Promise<Map<string, ProfitReview>> {
  const out = new Map<string, ProfitReview>();
  if (!orderIds.length) return out;
  const db = await getDb();
  const rows = await db.select({
    orderId: finProfitReviews.orderId, reviewedBy: finProfitReviews.reviewedBy, reviewer: staffUsers.name,
    reviewedAt: finProfitReviews.reviewedAt, note: finProfitReviews.note, netUsd: finProfitReviews.netUsd,
  }).from(finProfitReviews).leftJoin(staffUsers, eq(staffUsers.id, finProfitReviews.reviewedBy))
    .where(inArray(finProfitReviews.orderId, orderIds));
  for (const r of rows) out.set(r.orderId, { ...r, netUsd: Number(r.netUsd) });
  return out;
}

export async function profitReview(orderId: string): Promise<ProfitReview | null> {
  return (await profitReviews([orderId])).get(orderId) ?? null;
}

/** Mark the profit of an order as reviewed at its current figures. Marking again replaces the earlier mark. */
export async function markProfitReviewed(st: { id: string }, orderId: string, note: string | null): Promise<Result<{ orderNo: string; netUsd: number }>> {
  const p = await orderProfit(orderId);
  if (!p) return err('notFound');
  const db = await getDb();
  try {
    await db.transaction(async (tx) => {
      const set = { reviewedBy: st.id, reviewedAt: new Date(), note, netUsd: p.netUsd.toFixed(2) };
      await tx.insert(finProfitReviews).values({ orderId, ...set }).onConflictDoUpdate({ target: finProfitReviews.orderId, set });
      await audit(tx, {
        actorType: 'staff', actorId: st.id, action: 'fin_profit.review', entity: 'order', entityId: orderId,
        diff: { orderNo: p.orderNo, revenueUsd: p.revenueUsd, costUsd: p.costUsd, netUsd: p.netUsd, note },
      });
    });
    return ok({ orderNo: p.orderNo, netUsd: p.netUsd });
  } catch (e) {
    console.error('[finance] profit review', e);
    return err('generic');
  }
}

/** Take the review mark off an order. */
export async function undoProfitReview(st: { id: string }, orderId: string): Promise<Result<true>> {
  const db = await getDb();
  try {
    const found = await db.transaction(async (tx) => {
      const [r] = await tx.delete(finProfitReviews).where(eq(finProfitReviews.orderId, orderId))
        .returning({ reviewedBy: finProfitReviews.reviewedBy, reviewedAt: finProfitReviews.reviewedAt, note: finProfitReviews.note, netUsd: finProfitReviews.netUsd });
      if (!r) return false;
      await audit(tx, { actorType: 'staff', actorId: st.id, action: 'fin_profit.unreview', entity: 'order', entityId: orderId, diff: r });
      return true;
    });
    return found ? ok(true as const) : err('notFound');
  } catch (e) {
    console.error('[finance] profit review undo', e);
    return err('generic');
  }
}
