import 'server-only';
import { cache } from 'react';
import { sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { endOfKsaToday, ksaDay } from '@/modules/crm/dates';

export type StaffCounts = { awaitingPricing: number; pendingTransfers: number; openTickets: number; dueFollowUps: number; dueTasks: number; invoicesToApprove: number; invoicesToSend: number };

/**
 * Badge numbers for the staff sidebar. One round trip, cached per request.
 * `salesId` is the signed-in sales employee (role support): their tickets and follow-ups cover their own customers only.
 * `staffId` is whoever is signed in: `dueTasks` counts their open tasks due today (Saudi time) or earlier.
 */
export const staffCounts = cache(async (salesId?: string, staffId?: string): Promise<StaffCounts> => {
  const db = await getDb();
  const mine = salesId ? sql`and c.owner_id = ${salesId}::uuid` : sql``;
  const due = endOfKsaToday().toISOString();
  const r = await db.execute(sql`
    select
      (select count(*)::int from orders o join customers c on c.id = o.customer_id where o.status = 'awaiting_pricing' ${mine}) as "awaitingPricing",
      (select count(*)::int from payments where method in ('bank_transfer','wechat','alipay') and status = 'pending') as "pendingTransfers",
      (select count(*)::int from tickets t join customers c on c.id = t.customer_id where t.status = 'open' ${mine}) as "openTickets",
      (select count(*)::int from invoices where status = 'draft' and approved_at is null) as "invoicesToApprove",
      (select count(*)::int from invoices i join customers c on c.id = i.customer_id where i.status = 'draft' and i.approved_at is not null ${mine}) as "invoicesToSend",
      (select count(*)::int from customers c where c.follow_up_at <= ${due}::timestamptz ${mine}) as "dueFollowUps",
      ${staffId ? sql`(select count(*)::int from staff_tasks where assignee_id = ${staffId}::uuid and status <> 'done' and due_on <= ${ksaDay(new Date())}::date)` : sql`0`} as "dueTasks"
  `);
  return r.rows[0] as StaffCounts;
});
