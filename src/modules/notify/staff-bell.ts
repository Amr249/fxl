import 'server-only';
import { and, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { FILTER_STAGES } from '@/modules/containers/rules';

// Who in FXL hears about what: the bell inside the staff console. notify() and notifyStaff() (./index.ts) ring it for
// every event in ROUTES, in the same transaction as the change; `ringStaff` alone is for events that send no email.
// A sales employee hears about their own customers only; a customer nobody owns goes to the sales manager.
type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>['transaction']>[0]>[0];
type Db = Awaited<ReturnType<typeof getDb>> | Tx;

/** `once`: while an earlier one on the same order is unread, no second row (several files uploaded one after the other). */
type Route = { roles?: ('admin' | 'ops' | 'finance' | 'support')[]; owner?: boolean; once?: boolean };
const ROUTES: Record<string, Route> = {
  // the customer did something
  'customer.new': { roles: ['admin'], owner: true },
  'order.submitted': { roles: ['admin', 'ops'], owner: true },
  'order.customer_reply': { roles: ['admin', 'ops'], owner: true },
  'order.cancelled': { roles: ['admin', 'ops'], owner: true },
  'packing.updated': { roles: ['ops'], owner: true, once: true },
  'documents.uploaded': { roles: ['ops'], owner: true, once: true },
  'quote.accepted': { roles: ['admin', 'ops'], owner: true },
  'quote.rejected': { roles: ['admin', 'ops'], owner: true },
  'payment.receipt': { roles: ['admin', 'finance'] },
  'claim.new': { roles: ['admin', 'ops', 'finance'], owner: true },
  'ticket.message': { roles: ['admin'], owner: true },
  // a customer asked the AI assistant for a person: everyone who can reply (not the accountant); the first to reply takes it
  'agent.handoff': { roles: ['admin', 'ops', 'support'] },
  // once a week: the questions the customer assistant could not answer, for management to add the answers
  'agent.gaps': { roles: ['admin'] },
  'store.quote_request': { roles: ['admin'], owner: true },
  // waits for a colleague
  'invoice.request': { roles: ['admin', 'finance'] },
  'invoice.drafts': { roles: ['admin', 'finance'] },
  'invoice.approved': { roles: ['ops'], owner: true },
  'order.handoff': { roles: ['ops'] },
  'quote.approval': { roles: ['admin'] },
  'credit.requested': { roles: ['admin'] },
  'expense.submitted': { roles: ['admin'] },
  // news the employee passes on to the customer, or needs to go on working
  'payment.received': { roles: ['admin', 'ops'], owner: true },
  'payment.rejected': { owner: true },
  'claim.status': { owner: true },
  'order.status': { owner: true },
  'order.needs_action': { owner: true },
  'warehouse.received': { owner: true },
  'warehouse.mismatch': { owner: true },
  'warehouse.waybill': { owner: true },
  'shipment.stage': { owner: true },
  'purchase.stage': { owner: true },
  'acd.approved': { owner: true },
  'inspection.report': { owner: true },
  'supplier_payment.recorded': { owner: true },
  // for one employee only (payload.staffId)
  'customer.assigned': {}, 'ticket.assigned': {}, 'expense.approved': {}, 'expense.rejected': {}, 'credit.decided': {}, 'quote.decided': {},
};
/** Every kind of event the bell shows, besides the task ones. */
export const BELL_EVENTS = [...Object.keys(ROUTES), 'invoice.overdue', 'container.late'];

export type RingOpts = {
  /** The employee who did it: never told about their own action. */
  by?: string | null;
  /** Others to tell besides the event's usual readers (a ticket's employee). */
  also?: (string | null | undefined)[];
};

/** Writes one bell row for every active employee the event concerns. `payload.staffId`: for that one employee only. */
export async function ringStaff(db: Db, type: string, payload: Record<string, unknown>, opts: RingOpts = {}) {
  const route = ROUTES[type];
  if (!route) return;
  const { staffId, ...rest } = payload;
  const u = s.staffUsers;
  const id = (k: string) => (typeof payload[k] === 'string' && payload[k] ? (payload[k] as string) : null);
  const customerId = id('customerId'), orderId = id('orderId');
  const cols = { id: s.customers.id, name: s.customers.fullName, ownerId: s.customers.ownerId };
  const [c] = customerId ? await db.select(cols).from(s.customers).where(eq(s.customers.id, customerId)).limit(1)
    : orderId ? await db.select(cols).from(s.customers).innerJoin(s.orders, eq(s.orders.customerId, s.customers.id)).where(eq(s.orders.id, orderId)).limit(1) : [];

  let who: SQL | undefined;
  if (typeof staffId === 'string') who = eq(u.id, staffId);
  else {
    const also = (opts.also ?? []).filter((x): x is string => !!x);
    who = or(
      route.roles?.length ? inArray(u.role, route.roles) : undefined,
      route.owner && c ? (c.ownerId ? eq(u.id, c.ownerId) : and(eq(u.role, 'support'), eq(u.teamLead, true))) : undefined,
      also.length ? inArray(u.id, also) : undefined,
    );
  }
  if (!who) return;
  const to = await db.select({ id: u.id }).from(u).where(and(who, eq(u.status, 'active')));
  const n = s.staffNotifications;
  const waiting = route.once && orderId && to.length ? new Set((await db.select({ id: n.staffId }).from(n)
    .where(and(eq(n.type, type), isNull(n.readAt), inArray(n.staffId, to.map((x) => x.id)), sql`${n.payload}->>'orderId' = ${orderId}`))).map((x) => x.id)) : null;
  const rows = to.filter((x) => x.id !== opts.by && !waiting?.has(x.id))
    .map((x) => ({ staffId: x.id, type, payload: { ...rest, ...(c ? { customerId: c.id, customerName: c.name } : {}) } }));
  if (rows.length) await db.insert(s.staffNotifications).values(rows);
}

/**
 * Reminders that come with the date, not with an action: an invoice past its due date (accountant, management, the customer's
 * employee) and a container past its preparation deadline (operations, management). Follow-ups are tasks: ./staff-inbox.ts reminds of them.
 * Run daily by the cron. Safe to repeat: each reminder has a unique key; what is more than a week old is left out.
 */
export async function remindDates(day: string): Promise<number> {
  const db = await getDb();
  const one = async (q: SQL) => Number(((await db.execute(sql`with ins as (${q} on conflict (dedupe_key) do nothing returning 1) select count(*)::int as n from ins`)).rows[0] as { n: number } | undefined)?.n ?? 0);
  const ksa = (col: SQL) => sql`(${col} at time zone 'Asia/Riyadh')::date`;
  const invoices = await one(sql`
    insert into staff_notifications (staff_id, type, payload, dedupe_key)
    select u.id, 'invoice.overdue', jsonb_build_object('invoiceId', i.id, 'invoiceNo', i.invoice_no, 'orderId', i.order_id, 'amount', (i.total - i.amount_paid)::text, 'currency', i.currency, 'customerId', c.id, 'customerName', c.full_name),
      'invoice.overdue:' || i.id || ':' || ${ksa(sql`i.due_date`)} || ':' || u.id
    from invoices i join customers c on c.id = i.customer_id join staff_users u on u.status = 'active' and (u.role in ('admin', 'finance') or u.id = c.owner_id)
    where i.status in ('unpaid', 'partially_paid') and ${ksa(sql`i.due_date`)} < ${day}::date and ${ksa(sql`i.due_date`)} >= ${day}::date - 7`);
  const containers = await one(sql`
    insert into staff_notifications (staff_id, type, payload, dedupe_key)
    select u.id, 'container.late', jsonb_build_object('containerId', k.id, 'containerNo', k.number), 'container.late:' || k.id || ':' || k.prep_deadline_on || ':' || u.id
    from containers k join staff_users u on u.status = 'active' and u.role in ('admin', 'ops')
    where k.status in (${sql.join(FILTER_STAGES.china.map((x) => sql`${x}`), sql`, `)}) and k.prep_deadline_on < ${day}::date and k.prep_deadline_on >= ${day}::date - 7`);
  return invoices + containers;
}
