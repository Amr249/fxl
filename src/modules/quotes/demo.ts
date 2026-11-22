import { and, eq, isNull } from 'drizzle-orm';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import * as s from '@/db/schema';

/**
 * Development demo: line items for the open quote on SH-2611-1004 (total 4,850 SAR), so the quote panel shows a
 * real breakdown. Idempotent: does nothing when the quote already has lines.
 */
export async function seedQuotesDemo(db: PgliteDatabase<typeof s>, ctx: { customerId: string; orderIds: Record<string, string> }) {
  const orderId = ctx.orderIds['SH-2611-1004'];
  if (!orderId) return;
  const [q] = await db.select().from(s.quotes).where(eq(s.quotes.orderId, orderId)).limit(1);
  if (!q) return;
  const has = await db.select({ id: s.quoteLines.id }).from(s.quoteLines).where(eq(s.quoteLines.quoteId, q.id)).limit(1);
  if (has.length) return;
  // 3.5 × 950 + 850 + 675 = 4,850
  await db.insert(s.quoteLines).values([
    { quoteId: q.id, labelAr: 'شحن بحري جزئي (LCL) من ييوو إلى الدمام — 3.5 م³', labelEn: 'Sea freight LCL Yiwu → Dammam — 3.5 CBM', qty: '3.5', unitPrice: '950.00', amount: '3325.00' },
    { quoteId: q.id, labelAr: 'تخليص جمركي ورسوم الميناء', labelEn: 'Customs clearance and port fees', qty: '1', unitPrice: '850.00', amount: '850.00' },
    { quoteId: q.id, labelAr: 'توصيل داخلي إلى الرياض (باب المستودع)', labelEn: 'Inland delivery to Riyadh (warehouse door)', qty: '1', unitPrice: '675.00', amount: '675.00' },
  ]);
  await db.update(s.quotes).set({ notes: 'السعر يشمل الشحن والتخليص والتوصيل حتى المستودع. مدة الشحن المتوقعة 30–35 يوماً من تاريخ الاستلام في ييوو. الرسوم الجمركية على البضاعة تُحتسب حسب البيان.' })
    .where(and(eq(s.quotes.id, q.id), isNull(s.quotes.notes)));
}
