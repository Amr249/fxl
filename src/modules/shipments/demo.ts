import { and, eq, isNull } from 'drizzle-orm';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import * as s from '@/db/schema';

/** Development demo: fills mode, B/L, volume and weight on the two demo shipments. Idempotent. */
export async function seedShipmentsDemo(db: PgliteDatabase<typeof s>, ctx: { customerId: string; orderIds: Record<string, string> }) {
  void ctx;
  const rows: { tracking: string; v: Partial<typeof s.shipments.$inferInsert> }[] = [
    { tracking: 'FXL-T-58102', v: { mode: 'sea', blNo: 'MAEU241188730', cbm: '28.400', weightKg: '17850.00', trackingUrl: 'https://www.maersk.com/tracking/MSKU7841203' } },
    { tracking: 'FXL-T-58077', v: { mode: 'air', blNo: '784-55120931', cbm: '2.150', weightKg: '412.50' } },
  ];
  for (const r of rows)
    await db.update(s.shipments).set(r.v).where(and(eq(s.shipments.trackingNo, r.tracking), isNull(s.shipments.mode)));
}
