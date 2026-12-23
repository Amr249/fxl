import 'server-only';
import { eq } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { ringStaff, type RingOpts } from './staff-bell';

type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>['transaction']>[0]>[0];
type Db = Awaited<ReturnType<typeof getDb>> | Tx;

/**
 * Every customer-facing event goes through here, inside the same transaction as the change (employees hear about it on their own bell, ./staff-bell.ts):
 * one row for the in-app bell, plus outbox rows for WhatsApp / email (sent later by the outbox job,
 * modules/notify/sender.ts). Operational summaries also reach subscribed email addresses when
 * WhatsApp is the primary channel. Neither channel is queued twice.
 *
 * type: order.submitted | order.needs_action | quote.sent | quote.accepted | quote.rejected | invoice.issued |
 *       payment.received | payment.rejected | shipment.stage | ticket.reply | order.status | ...
 * payload: anything the templates need (orderNo, orderId, invoiceNo, stage, ...). Keep it small and JSON-safe.
 */
export async function notify(db: Db, customerId: string, type: string, payload: Record<string, unknown>, opts: { staff?: boolean; bell?: boolean } & RingOpts = {}) {
  const [c] = await db.select({ channel: s.customers.otpChannel, locale: s.customers.locale, email: s.customers.email, mail: s.customers.notifyEmail, wa: s.customers.notifyWhatsapp })
    .from(s.customers).where(eq(s.customers.id, customerId));
  if (!c) return;
  await db.insert(s.notifications).values({ customerId, type, payload });
  const base = { event: type, payload: { ...payload, customerId, locale: c.locale } };
  const whatsapp = c.channel === 'whatsapp' && c.wa && whatsappReady();
  const summary = /^(warehouse|shipment|invoice|payment|order|quote|purchase)\./.test(type);
  const rows = [
    ...(whatsapp ? [{ ...base, channel: 'whatsapp' }] : []),
    ...(c.mail && c.email && (!whatsapp || summary) ? [{ ...base, channel: 'email' }] : []),
    ...(opts.staff ? [{ ...base, channel: 'staff' }] : []),
  ];
  if (rows.length) { await db.insert(s.outbox).values(rows); devKick(); }
  // the staff bell, unless notifyStaff() announces the same thing in this transaction
  if (opts.bell !== false && !TOLD_BY_STAFF_EVENT.has(type)) await ringStaff(db, type, { ...payload, customerId }, opts);
}

/** Customer events whose staff side is written by notifyStaff() next to them. */
const TOLD_BY_STAFF_EVENT = new Set(['order.submitted', 'quote.rejected']);

const whatsappReady = () => !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
/** Whether messages to this customer go out at all; if not, staff are told (they still see every update in the portal). */
export const canMessage = (c: { email: string | null; phone: string | null; channel: string }) =>
  c.channel === 'whatsapp' && whatsappReady() ? !!c.phone : !!c.email;

/** Development: send queued messages (printed to the terminal) a moment after the transaction commits. Production uses the cron route. */
function devKick() {
  if (process.env.NODE_ENV === 'production') return;
  setTimeout(() => { void import('./sender').then((m) => m.kickOutbox()); }, 1000);
}

/**
 * Event for FXL staff only (new order, receipt uploaded, new ticket message). It goes to the shared staff list;
 * with `payload.staffId` it goes to that one staff user instead (the owner's decision on an accountant's expense).
 * The bell in the staff console rings too, for the employees ./staff-bell.ts names. `bell: false`: email only.
 */
export async function notifyStaff(db: Db, type: string, payload: Record<string, unknown>, opts: RingOpts & { bell?: boolean } = {}) {
  if (opts.bell !== false) await ringStaff(db, type, payload, opts);
  await db.insert(s.outbox).values({ event: type, payload, channel: 'staff' });
  devKick();
}

/** Append-only audit trail for staff and system changes. */
export async function audit(db: Db, a: { actorType: 'customer' | 'staff' | 'system'; actorId?: string | null; action: string; entity: string; entityId: string; diff?: unknown }) {
  await db.insert(s.auditLog).values({ ...a, actorId: a.actorId ?? null, diff: a.diff ?? null });
}
