import 'server-only';
import { cache } from 'react';
import { sql } from 'drizzle-orm';
import { getDb } from '@/db';

export type StaffCounts = { awaitingPricing: number; pendingTransfers: number; openTickets: number };

/** Badge numbers for the staff sidebar. One round trip, cached per request. */
export const staffCounts = cache(async (): Promise<StaffCounts> => {
  const db = await getDb();
  const r = await db.execute(sql`
    select
      (select count(*)::int from orders where status = 'awaiting_pricing') as "awaitingPricing",
      (select count(*)::int from payments where method = 'bank_transfer' and status = 'pending') as "pendingTransfers",
      (select count(*)::int from tickets where status = 'open') as "openTickets"
  `);
  return r.rows[0] as StaffCounts;
});
