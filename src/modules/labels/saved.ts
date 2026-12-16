// The carton label numbers saved on the order (orders.details.labels): typed once, by the customer or by FXL staff,
// seen by both, and editable at any time. The last save wins; the audit log keeps every change.
import { eq, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { orders } from '@/db/schema';
import { audit } from '@/modules/notify';

export type SavedLabels = { n: number; kg: number; cbm: number; by: 'customer' | 'staff'; at: string };

export function labelsOf(details: unknown): SavedLabels | null {
  const l = (details as { labels?: Partial<SavedLabels> } | null)?.labels;
  if (!l || !Number.isFinite(Number(l.n)) || Number(l.n) < 1) return null;
  return { n: Number(l.n), kg: Number(l.kg) || 0, cbm: Number(l.cbm) || 0, by: l.by === 'staff' ? 'staff' : 'customer', at: String(l.at ?? '') };
}

export async function saveLabels(orderId: string, v: { n: number; kg: number; cbm: number }, by: { type: 'customer' | 'staff'; id: string }) {
  const db = await getDb();
  const next: SavedLabels = { ...v, by: by.type, at: new Date().toISOString() };
  await db.transaction(async (tx) => {
    const [o] = await tx.select({ details: orders.details }).from(orders).where(eq(orders.id, orderId)).limit(1);
    await tx.update(orders).set({ details: sql`coalesce(${orders.details}, '{}'::jsonb) || ${JSON.stringify({ labels: next })}::jsonb` }).where(eq(orders.id, orderId));
    await audit(tx, { actorType: by.type, actorId: by.id, action: 'order.labels', entity: 'order', entityId: orderId, diff: { from: labelsOf(o?.details), to: v } });
  });
}
