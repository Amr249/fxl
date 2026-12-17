import 'server-only';
import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { qWhere } from '@/lib/search-sql';

const { tickets, ticketMessages, orders, customers, staffUsers, files } = s;

export type TicketRow = typeof tickets.$inferSelect;

const listCols = {
  id: tickets.id, ticketNo: tickets.ticketNo, subject: tickets.subject, category: tickets.category, status: tickets.status,
  lastMessageAt: tickets.lastMessageAt, createdAt: tickets.createdAt, orderId: tickets.orderId, orderNo: orders.orderNo,
};

/**
 * A sales employee handles only the tickets of customers they own: their staff id, passed as `owner` below.
 * Management and operations are not limited (undefined).
 */
/** A sales employee's tickets: their own customers', the ones assigned to them, and assistant hand-overs nobody has taken yet. */
const ownTickets = (owner: string) => or(eq(customers.ownerId, owner), eq(tickets.assignedTo, owner),
  and(isNull(tickets.assignedTo), sql`${tickets.id} in (select ticket_id from agent_chats where ticket_id is not null)`))!;

export const ticketOwnerScope = (st: { id: string; role: string }) => (st.role === 'support' ? st.id : undefined);

/** Status order for the staff queue: waiting for FXL first, then waiting for the customer, then done. */
const statusRank = sql`case ${tickets.status} when 'open' then 0 when 'answered' then 1 when 'resolved' then 2 else 3 end`;

export const supportRepo = {
  async ticketNoExists(no: string) {
    const db = await getDb();
    const [r] = await db.select({ id: tickets.id }).from(tickets).where(eq(tickets.ticketNo, no)).limit(1);
    return !!r;
  },

  // ---------------------------------------------------------------- customer
  /** One page of the customer's tickets, newest activity first, with how many there are in all. */
  async listForCustomer(customerId: string, statuses: string[] | undefined, page: number, size: number, q?: string) {
    const db = await getDb();
    const where = and(eq(tickets.customerId, customerId), ...(statuses ? [inArray(tickets.status, statuses)] : []), qWhere(q, [tickets.ticketNo, tickets.subject, orders.orderNo]));
    const [rows, [{ n }]] = await Promise.all([
      db.select(listCols).from(tickets).leftJoin(orders, eq(orders.id, tickets.orderId))
        .where(where).orderBy(desc(tickets.lastMessageAt), desc(tickets.id)).limit(size).offset((page - 1) * size),
      db.select({ n: count() }).from(tickets).leftJoin(orders, eq(orders.id, tickets.orderId)).where(where),
    ]);
    return { rows, total: n };
  },
  async countsForCustomer(customerId: string) {
    const db = await getDb();
    const rows = await db.select({ status: tickets.status, n: count() }).from(tickets).where(eq(tickets.customerId, customerId)).groupBy(tickets.status);
    const by = Object.fromEntries(rows.map((r) => [r.status, Number(r.n)])) as Record<string, number>;
    return { all: rows.reduce((a, r) => a + Number(r.n), 0), open: by.open ?? 0, answered: by.answered ?? 0, closed: (by.resolved ?? 0) + (by.closed ?? 0) };
  },
  /** The ticket, only when it belongs to the customer (pass null for staff). */
  async get(id: string, customerId: string | null) {
    const db = await getDb();
    const [r] = await db.select({ ticket: tickets, orderNo: orders.orderNo }).from(tickets).leftJoin(orders, eq(orders.id, tickets.orderId))
      .where(and(eq(tickets.id, id), ...(customerId ? [eq(tickets.customerId, customerId)] : []))).limit(1);
    return r ?? null;
  },
  async messages(ticketId: string) {
    const db = await getDb();
    return db.select({
      id: ticketMessages.id, author: ticketMessages.author, authorId: ticketMessages.authorId, body: ticketMessages.body, createdAt: ticketMessages.createdAt,
      staffName: staffUsers.name,
      file: { id: files.id, name: files.name, size: files.size, mime: files.mime },
    }).from(ticketMessages)
      .leftJoin(staffUsers, and(eq(ticketMessages.author, 'staff'), eq(staffUsers.id, ticketMessages.authorId)))
      .leftJoin(files, and(eq(files.id, ticketMessages.fileId), isNull(files.deletedAt)))
      .where(eq(ticketMessages.ticketId, ticketId))
      .orderBy(asc(ticketMessages.createdAt), asc(ticketMessages.id));
  },
  async customerOrders(customerId: string) {
    const db = await getDb();
    return db.select({ id: orders.id, orderNo: orders.orderNo, type: orders.type, status: orders.status }).from(orders)
      .where(eq(orders.customerId, customerId)).orderBy(desc(orders.createdAt)).limit(200);
  },
  async orderOwned(orderId: string, customerId: string) {
    const db = await getDb();
    const [r] = await db.select({ id: orders.id, orderNo: orders.orderNo }).from(orders).where(and(eq(orders.id, orderId), eq(orders.customerId, customerId))).limit(1);
    return r ?? null;
  },
  /** Only the ticket customer's own, live files can be attached (uploads by staff are stored under the customer too). */
  async validFiles(ids: string[], customerId: string) {
    if (!ids.length) return [];
    const db = await getDb();
    const rows = await db.select({ id: files.id }).from(files).where(and(inArray(files.id, ids), eq(files.customerId, customerId), isNull(files.deletedAt)));
    const okIds = new Set(rows.map((r) => r.id));
    return ids.filter((id) => okIds.has(id));
  },

  // ---------------------------------------------------------------- staff
  /** One page of the staff ticket queue, with how many tickets match the filters. */
  async queue(f: { status?: string; category?: string; q?: string; assigned?: 'me' | 'none'; staffId: string; owner?: string; page: number; size: number }) {
    const db = await getDb();
    const conds: SQL[] = [];
    if (f.owner) conds.push(ownTickets(f.owner));
    if (f.status === 'active') conds.push(inArray(tickets.status, ['open', 'answered']));
    else if (f.status) conds.push(eq(tickets.status, f.status));
    if (f.category) conds.push(eq(tickets.category, f.category));
    if (f.assigned === 'me') conds.push(eq(tickets.assignedTo, f.staffId));
    if (f.assigned === 'none') conds.push(isNull(tickets.assignedTo));
    if (f.q) {
      const like = `%${f.q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
      conds.push(or(ilike(tickets.ticketNo, like), ilike(tickets.subject, like), ilike(customers.fullName, like), ilike(customers.accountCode, like),
        ilike(customers.companyName, like), ilike(customers.phone, like), ilike(orders.orderNo, like))!);
    }
    const where = conds.length ? and(...conds) : undefined;
    const [{ n }] = await db.select({ n: count() }).from(tickets)
      .innerJoin(customers, eq(customers.id, tickets.customerId))
      .leftJoin(orders, eq(orders.id, tickets.orderId))
      .where(where);
    const rows = await db.select({
      ...listCols, assignedTo: tickets.assignedTo, assigneeName: staffUsers.name,
      customerId: customers.id, customerName: customers.fullName, accountCode: customers.accountCode, companyName: customers.companyName,
    }).from(tickets)
      .innerJoin(customers, eq(customers.id, tickets.customerId))
      .leftJoin(orders, eq(orders.id, tickets.orderId))
      .leftJoin(staffUsers, eq(staffUsers.id, tickets.assignedTo))
      .where(where)
      .orderBy(statusRank, sql`case when ${tickets.status} = 'open' then ${tickets.lastMessageAt} end asc nulls last`, desc(tickets.lastMessageAt), desc(tickets.id))
      .limit(f.size).offset((f.page - 1) * f.size);
    return { rows, total: n };
  },
  async staffDetail(id: string, owner?: string) {
    const db = await getDb();
    const [r] = await db.select({
      ticket: tickets, orderNo: orders.orderNo, assigneeName: staffUsers.name,
      customer: { id: customers.id, fullName: customers.fullName, accountCode: customers.accountCode, companyName: customers.companyName, phone: customers.phone, email: customers.email, locale: customers.locale },
    }).from(tickets)
      .innerJoin(customers, eq(customers.id, tickets.customerId))
      .leftJoin(orders, eq(orders.id, tickets.orderId))
      .leftJoin(staffUsers, eq(staffUsers.id, tickets.assignedTo))
      .where(and(eq(tickets.id, id), owner ? ownTickets(owner) : undefined)).limit(1);
    return r ?? null;
  },
  /** Whether the ticket exists and, for a sales employee, belongs to one of their customers. */
  async staffCan(id: string, owner?: string) {
    const db = await getDb();
    const [r] = await db.select({ id: tickets.id }).from(tickets).innerJoin(customers, eq(customers.id, tickets.customerId))
      .where(and(eq(tickets.id, id), owner ? ownTickets(owner) : undefined)).limit(1);
    return !!r;
  },
  /** Tickets waiting for FXL: how many, and the oldest ones (dashboard). */
  async openForStaff(owner: string | undefined, limit: number) {
    const db = await getDb();
    const where = and(eq(tickets.status, 'open'), owner ? ownTickets(owner) : undefined);
    const [rows, [{ n }]] = await Promise.all([
      db.select({ id: tickets.id, ticketNo: tickets.ticketNo, subject: tickets.subject, lastMessageAt: tickets.lastMessageAt, customer: customers.fullName })
        .from(tickets).innerJoin(customers, eq(customers.id, tickets.customerId)).where(where).orderBy(asc(tickets.lastMessageAt)).limit(limit),
      db.select({ n: count() }).from(tickets).innerJoin(customers, eq(customers.id, tickets.customerId)).where(where),
    ]);
    return { rows, total: Number(n) };
  },
};
