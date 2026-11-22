import 'server-only';
import { eq } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';

type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>['transaction']>[0]>[0];
type Db = Awaited<ReturnType<typeof getDb>> | Tx;

/**
 * Every customer-facing event goes through here, inside the same transaction as the change:
 * one row for the in-app bell, plus outbox rows for WhatsApp / email (sent later by the outbox job,
 * modules/notify/sender.ts). The customer's notify preferences decide the channels.
 *
 * type: order.submitted | order.needs_action | quote.sent | quote.accepted | quote.rejected | invoice.issued |
 *       payment.received | payment.rejected | shipment.stage | ticket.reply | order.status | ...
 * payload: anything the templates need (orderNo, orderId, invoiceNo, stage, ...). Keep it small and JSON-safe.
 */
export async function notify(db: Db, customerId: string, type: string, payload: Record<string, unknown>, opts: { staff?: boolean } = {}) {
  const [c] = await db.select({ wa: s.customers.notifyWhatsapp, em: s.customers.notifyEmail, locale: s.customers.locale })
    .from(s.customers).where(eq(s.customers.id, customerId));
  if (!c) return;
  await db.insert(s.notifications).values({ customerId, type, payload });
  const base = { event: type, payload: { ...payload, customerId, locale: c.locale } };
  const rows = [
    ...(c.wa ? [{ ...base, channel: 'whatsapp' }] : []),
    ...(c.em ? [{ ...base, channel: 'email' }] : []),
    ...(opts.staff ? [{ ...base, channel: 'staff' }] : []),
  ];
  if (rows.length) { await db.insert(s.outbox).values(rows); devKick(); }
}

/** Development: send queued messages (printed to the terminal) a moment after the transaction commits. Production uses the cron route. */
function devKick() {
  if (process.env.NODE_ENV === 'production') return;
  setTimeout(() => { void import('./sender').then((m) => m.kickOutbox()); }, 1000);
}

/** Event for FXL staff only (new order, receipt uploaded, new ticket message). */
export async function notifyStaff(db: Db, type: string, payload: Record<string, unknown>) {
  await db.insert(s.outbox).values({ event: type, payload, channel: 'staff' });
  devKick();
}

/** Append-only audit trail for staff and system changes. */
export async function audit(db: Db, a: { actorType: 'customer' | 'staff' | 'system'; actorId?: string | null; action: string; entity: string; entityId: string; diff?: unknown }) {
  await db.insert(s.auditLog).values({ ...a, actorId: a.actorId ?? null, diff: a.diff ?? null });
}
