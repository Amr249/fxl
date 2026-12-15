import 'server-only';
import { and, count, desc, eq, isNull, sql } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';

export type NotificationRow = typeof s.notifications.$inferSelect;
export type OutboxRow = typeof s.outbox.$inferSelect;

export const notifyRepo = {
  async list(customerId: string, f: { unread?: boolean; limit: number; offset: number }) {
    const db = await getDb();
    const conds = [eq(s.notifications.customerId, customerId), ...(f.unread ? [isNull(s.notifications.readAt)] : [])];
    return db.select().from(s.notifications).where(and(...conds))
      .orderBy(desc(s.notifications.createdAt), desc(s.notifications.id)).limit(f.limit).offset(f.offset);
  },
  async counts(customerId: string) {
    const db = await getDb();
    const [r] = await db.select({ all: count(), unread: sql<number>`count(*) filter (where ${s.notifications.readAt} is null)::int` })
      .from(s.notifications).where(eq(s.notifications.customerId, customerId));
    return { all: Number(r?.all ?? 0), unread: Number(r?.unread ?? 0) };
  },
  async get(customerId: string, id: number) {
    const db = await getDb();
    const [n] = await db.select().from(s.notifications).where(and(eq(s.notifications.id, id), eq(s.notifications.customerId, customerId))).limit(1);
    return n ?? null;
  },
  async markRead(customerId: string, id: number) {
    const db = await getDb();
    await db.update(s.notifications).set({ readAt: new Date() })
      .where(and(eq(s.notifications.id, id), eq(s.notifications.customerId, customerId), isNull(s.notifications.readAt)));
  },
  async markAllRead(customerId: string) {
    const db = await getDb();
    await db.update(s.notifications).set({ readAt: new Date() }).where(and(eq(s.notifications.customerId, customerId), isNull(s.notifications.readAt)));
  },
  /** Old notifications may only carry a number (orderNo, invoiceNo, ticketNo): find the id, only among the customer's own records. */
  async idByNumber(customerId: string, kind: 'order' | 'invoice' | 'ticket', no: string) {
    const db = await getDb();
    if (kind === 'order') {
      const [r] = await db.select({ id: s.orders.id }).from(s.orders).where(and(eq(s.orders.orderNo, no), eq(s.orders.customerId, customerId))).limit(1);
      return r?.id ?? null;
    }
    if (kind === 'invoice') {
      const [r] = await db.select({ id: s.invoices.id }).from(s.invoices).where(and(eq(s.invoices.invoiceNo, no), eq(s.invoices.customerId, customerId), sql`${s.invoices.status} <> 'draft'`)).limit(1);
      return r?.id ?? null;
    }
    const [r] = await db.select({ id: s.tickets.id }).from(s.tickets).where(and(eq(s.tickets.ticketNo, no), eq(s.tickets.customerId, customerId))).limit(1);
    return r?.id ?? null;
  },

  // ---------------------------------------------------------------- outbox
  /**
   * Claims up to `limit` rows in one statement (UPDATE … WHERE id IN (SELECT … FOR UPDATE SKIP LOCKED) RETURNING),
   * so two workers running at the same time never get the same row. A claimed row is marked `sending` and its
   * attempts go up by one; sent_at holds the claim time while sending, so a row left behind by a crashed worker is
   * picked up again after 5 minutes.
   */
  async claim(limit: number): Promise<OutboxRow[]> {
    const db = await getDb();
    const r = await db.execute(sql`
      update outbox set status = 'sending', attempts = attempts + 1, sent_at = now()
      where id in (
        select id from outbox
        where attempts < 5 and (status = 'pending' or (status = 'sending' and sent_at < now() - interval '5 minutes'))
        order by created_at, id
        limit ${limit}
        for update skip locked
      )
      returning id, event, payload, channel, status, attempts, sent_at as "sentAt", created_at as "createdAt"`);
    return (r.rows as OutboxRow[]).sort((a, b) => a.id - b.id);
  },
  async markSent(id: number) {
    const db = await getDb();
    await db.update(s.outbox).set({ status: 'sent', sentAt: new Date() }).where(eq(s.outbox.id, id));
  },
  /** Back to pending for a retry, or failed for good after the 5th attempt. */
  async markFailed(id: number, attempts: number) {
    const db = await getDb();
    await db.update(s.outbox).set({ status: attempts >= 5 ? 'failed' : 'pending', sentAt: null }).where(eq(s.outbox.id, id));
  },
  async recipient(customerId: string) {
    const db = await getDb();
    const [c] = await db.select({ id: s.customers.id, fullName: s.customers.fullName, email: s.customers.email, phone: s.customers.phone, locale: s.customers.locale, status: s.customers.status })
      .from(s.customers).where(eq(s.customers.id, customerId)).limit(1);
    return c ?? null;
  },
  /** One staff user, for an alert addressed to them alone (payload.staffId). */
  async staffRecipient(staffId: string) {
    const db = await getDb();
    const [u] = await db.select({ id: s.staffUsers.id, name: s.staffUsers.name, email: s.staffUsers.email, phone: s.staffUsers.phone, status: s.staffUsers.status })
      .from(s.staffUsers).where(eq(s.staffUsers.id, staffId)).limit(1);
    return u ?? null;
  },
};
