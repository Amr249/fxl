import 'server-only';
import { cache } from 'react';
import { sql } from 'drizzle-orm';
import { getDb } from '@/db';

/** Badge numbers for the sidebar and the bell. One round trip, cached per request. */
export const navCounts = cache(async (customerId: string) => {
  const db = await getDb();
  const r = await db.execute(sql`
    select
      (select count(*)::int from notifications where customer_id = ${customerId} and read_at is null) as "unreadNotifications",
      (select count(*)::int from orders where customer_id = ${customerId} and status in ('needs_action','quote_ready')) as "ordersNeedingAction",
      (select count(*)::int from invoices where customer_id = ${customerId} and status in ('unpaid','partially_paid')) as "unpaidInvoices",
      (select count(*)::int from tickets where customer_id = ${customerId} and status = 'answered') as "ticketsAnswered"
  `);
  return r.rows[0] as { unreadNotifications: number; ordersNeedingAction: number; unpaidInvoices: number; ticketsAnswered: number };
});
