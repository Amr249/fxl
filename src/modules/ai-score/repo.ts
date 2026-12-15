import 'server-only';
import { and, count, eq, gte, sql } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { dueState } from '@/modules/crm/dates';
import { quoteState } from '@/modules/quotes/service';

const { customers, orders, quotes, invoices, crmEvents, customerNotes, tickets } = schema;
type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>['transaction']>[0]>[0];

const DAY = 86_400_000;
const daysSince = (d: Date | null | undefined, now: Date) => (d ? Math.max(0, Math.floor((now.getTime() - d.getTime()) / DAY)) : null);
const round2 = (n: number) => Math.round(n * 100) / 100;

export const aiScoreRepo = {
  /** Owner (for the access check) and the last scoring time (for the cooldown). */
  async current(id: string) {
    const db = await getDb();
    const [c] = await db.select({ ownerId: customers.ownerId, aiScoredAt: customers.aiScoredAt }).from(customers).where(eq(customers.id, id)).limit(1);
    return c ?? null;
  },
  /**
   * What the model is told about a customer: counts, totals, dates as "days ago" and CRM labels only.
   * Never a name, phone, email, company, account code, address, note or ticket text.
   */
  async customerFacts(customerId: string) {
    const db = await getDb();
    const now = new Date();
    const [c] = await db.select({
      stage: customers.stage, seriousness: customers.seriousness, source: customers.source, country: customers.country,
      createdAt: customers.createdAt, followUpAt: customers.followUpAt,
    }).from(customers).where(eq(customers.id, customerId)).limit(1);
    if (!c) return null;
    const lastOrderAt = sql<Date | null>`max(coalesce(${orders.submittedAt}, ${orders.createdAt}))`.mapWith((v) => (v ? new Date(v) : null));
    const [byOrder, [ord], quoteRows, invoiceRows, events, [notes], ticketRows] = await Promise.all([
      db.select({ type: orders.type, status: orders.status, n: count() }).from(orders).where(eq(orders.customerId, customerId)).groupBy(orders.type, orders.status),
      db.select({ last: lastOrderAt, handedOff: sql<number>`count(${orders.handoffAt})::int` }).from(orders).where(eq(orders.customerId, customerId)),
      db.select({ status: quotes.status, approval: quotes.approval, validUntil: quotes.validUntil, total: quotes.total, currency: quotes.currency, createdAt: quotes.createdAt })
        .from(quotes).innerJoin(orders, eq(orders.id, quotes.orderId)).where(eq(orders.customerId, customerId)).limit(500),
      db.select({ status: invoices.status, n: count() }).from(invoices).where(and(eq(invoices.customerId, customerId), sql`${invoices.status} <> 'draft'`)).groupBy(invoices.status),
      db.select({ kind: crmEvents.kind, n: count() }).from(crmEvents)
        .where(and(eq(crmEvents.customerId, customerId), gte(crmEvents.createdAt, new Date(now.getTime() - 30 * DAY)))).groupBy(crmEvents.kind),
      db.select({ n: count() }).from(customerNotes).where(eq(customerNotes.customerId, customerId)),
      db.select({ status: tickets.status, n: count() }).from(tickets).where(eq(tickets.customerId, customerId)).groupBy(tickets.status),
    ]);

    // only quotes that reached the customer: one waiting for, or refused by, management was never seen
    const sent = quoteRows.filter((q) => q.status !== 'pending' && q.approval !== 'pending' && q.approval !== 'rejected');
    const quoteFacts = { sent: 0, accepted: 0, rejected: 0, expired: 0 };
    const totals: Record<string, { sent: number; accepted: number; rejected: number; expired: number }> = {};
    let lastQuote: Date | null = null;
    for (const q of sent) {
      const state = quoteState(q, now);
      if (state === 'pending') continue;
      const t = (totals[q.currency] ??= { sent: 0, accepted: 0, rejected: 0, expired: 0 });
      const amount = Number(q.total) || 0;
      // every quote was sent; the answer (or its lapse) is counted on top
      quoteFacts.sent++;
      t.sent = round2(t.sent + amount);
      if (state !== 'sent') {
        quoteFacts[state]++;
        t[state] = round2(t[state] + amount);
      }
      if (!lastQuote || q.createdAt > lastQuote) lastQuote = q.createdAt;
    }
    const inv = Object.fromEntries(invoiceRows.map((r) => [r.status, r.n])) as Record<string, number>;
    const due = dueState(c.followUpAt, now);

    return {
      crm_stage: c.stage,
      manual_seriousness: c.seriousness ?? 'not_rated',
      source: c.source,
      country: c.country,
      days_since_signup: daysSince(c.createdAt, now),
      orders: {
        total: byOrder.reduce((a, r) => a + r.n, 0),
        by_type_and_status: byOrder.map((r) => ({ type: r.type, status: r.status, count: r.n })),
        handed_off_to_operations: (ord?.handedOff ?? 0) > 0,
        days_since_last_order: daysSince(ord?.last, now),
      },
      quotes: {
        ...quoteFacts,
        totals_by_currency: Object.entries(totals).map(([currency, t]) => ({ currency, ...t })),
        accepted_order_value: Object.entries(totals).filter(([, t]) => t.accepted > 0).map(([currency, t]) => ({ currency, amount: t.accepted })),
        days_since_last_quote: daysSince(lastQuote, now),
      },
      invoices: { paid: inv.paid ?? 0, partially_paid: inv.partially_paid ?? 0, unpaid: inv.unpaid ?? 0 },
      follow_up: { date_set: !!c.followUpAt, overdue: due === 'overdue' },
      crm_events_last_30_days: Object.fromEntries(events.map((e) => [e.kind, e.n])),
      notes_count: notes?.n ?? 0,
      tickets: { total: ticketRows.reduce((a, r) => a + r.n, 0), awaiting_staff_reply: ticketRows.find((r) => r.status === 'open')?.n ?? 0 },
    };
  },
  /** Stores the score. `seriousness` and `stage` are the employee's and are never touched here. */
  async save(tx: Tx, id: string, v: { aiScore: number; aiReasons: string[]; aiNextStep: string; aiModel: string | null; aiLocale: string }) {
    await tx.update(customers).set({ ...v, aiScoredAt: new Date() }).where(eq(customers.id, id));
  },
};
