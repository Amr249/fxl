import 'server-only';
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, ne, sql, type SQL } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { RECEIPT_METHODS, staffStatus } from './kinds';
import { PAGE_SIZE } from '@/lib/paging';
import { qWhere } from '@/lib/search-sql';

export type Db = Awaited<ReturnType<typeof getDb>>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type Conn = Db | Tx;

export type InvoiceTab = 'unpaid' | 'paid' | 'all';
const OPEN = ['unpaid', 'partially_paid'];
const WALLETS = [...RECEIPT_METHODS];

const listCols = {
  id: s.invoices.id, invoiceNo: s.invoices.invoiceNo, orderId: s.invoices.orderId, orderNo: s.orders.orderNo, currency: s.invoices.currency,
  total: s.invoices.total, amountPaid: s.invoices.amountPaid, status: s.invoices.status, kind: s.invoices.kind, dueDate: s.invoices.dueDate, issuedAt: s.invoices.issuedAt,
};
/** Not sent yet (waiting for the accountant, or approved and waiting to be sent): no customer-facing read may return it. */
const notDraft = () => ne(s.invoices.status, 'draft');

export const billingRepo = {
  async invoiceNoExists(db: Conn, no: string) {
    const [r] = await db.select({ n: count() }).from(s.invoices).where(eq(s.invoices.invoiceNo, no));
    return r.n > 0;
  },

  // ---------------------------------------------------------------- customer
  /** One page of the customer's invoices, newest first, with the total for the pager. */
  /** `q` looks in the invoice and order numbers of this customer's own invoices only. */
  async listForCustomer(customerId: string, tab: InvoiceTab, page = 1, size = PAGE_SIZE, q?: string) {
    const db = await getDb();
    const conds: SQL[] = [eq(s.invoices.customerId, customerId), notDraft()];
    if (tab === 'unpaid') conds.push(inArray(s.invoices.status, OPEN));
    if (tab === 'paid') conds.push(eq(s.invoices.status, 'paid'));
    const found = qWhere(q, [s.invoices.invoiceNo, s.orders.orderNo]);
    if (found) conds.push(found);
    const [rows, [{ n }]] = await Promise.all([
      db.select(listCols).from(s.invoices).innerJoin(s.orders, eq(s.orders.id, s.invoices.orderId))
        .where(and(...conds)).orderBy(desc(s.invoices.issuedAt), desc(s.invoices.id)).limit(size).offset((page - 1) * size),
      db.select({ n: count() }).from(s.invoices).innerJoin(s.orders, eq(s.orders.id, s.invoices.orderId)).where(and(...conds)),
    ]);
    return { rows, total: n };
  },

  async customerKpis(customerId: string) {
    const db = await getDb();
    const r = await db.execute(sql`
      select currency,
        coalesce(sum(case when status in ('unpaid','partially_paid') then total - amount_paid else 0 end), 0)::text as due,
        count(*) filter (where status in ('unpaid','partially_paid'))::int as open,
        count(*) filter (where status in ('unpaid','partially_paid') and due_date < now())::int as overdue
      from invoices where customer_id = ${customerId} and status <> 'draft' group by currency`);
    const paid = await db.execute(sql`
      select p.currency, coalesce(sum(p.amount), 0)::text as paid from payments p
      where p.customer_id = ${customerId} and p.status = 'paid' and date_trunc('year', coalesce(p.paid_at, p.created_at)) = date_trunc('year', now())
      group by p.currency`);
    return {
      byCurrency: r.rows as { currency: string; due: string; open: number; overdue: number }[],
      paidYear: paid.rows as { currency: string; paid: string }[],
    };
  },

  /** Invoice with bill-to, lines and payments. Pass customerId to restrict to the owner (a customer never gets a draft). */
  async detail(id: string, customerId?: string) {
    const db = await getDb();
    const [r] = await db.select({ invoice: s.invoices, orderNo: s.orders.orderNo, orderStatus: s.orders.status, customer: s.customers })
      .from(s.invoices).innerJoin(s.orders, eq(s.orders.id, s.invoices.orderId)).innerJoin(s.customers, eq(s.customers.id, s.invoices.customerId))
      .where(customerId ? and(eq(s.invoices.id, id), eq(s.invoices.customerId, customerId), notDraft()) : eq(s.invoices.id, id)).limit(1);
    if (!r) return null;
    const [lines, payments] = await Promise.all([
      db.select().from(s.invoiceLines).where(eq(s.invoiceLines.invoiceId, id)).orderBy(asc(s.invoiceLines.id)),
      db.select({ payment: s.payments, receiptName: s.files.name }).from(s.payments).leftJoin(s.files, eq(s.files.id, s.payments.receiptFileId))
        .where(eq(s.payments.invoiceId, id)).orderBy(desc(s.payments.createdAt)),
    ]);
    return { ...r, lines, payments };
  },

  // ---------------------------------------------------------------- payments
  async paymentById(db: Conn, id: string) {
    const [p] = await db.select().from(s.payments).where(eq(s.payments.id, id)).limit(1);
    return p ?? null;
  },
  async pendingTransfers(db: Conn, invoiceId: string) {
    const [r] = await db.select({ n: count() }).from(s.payments)
      .where(and(eq(s.payments.invoiceId, invoiceId), eq(s.payments.status, 'pending'), inArray(s.payments.method, WALLETS)));
    return r.n;
  },
  async paidSum(db: Conn, invoiceId: string) {
    const [r] = await db.select({ n: sql<string>`coalesce(sum(${s.payments.amount}), 0)::text` }).from(s.payments)
      .where(and(eq(s.payments.invoiceId, invoiceId), eq(s.payments.status, 'paid')));
    return Number(r.n);
  },

  // ---------------------------------------------------------------- staff (the list includes the ones not sent yet)
  /**
   * One page of invoices, newest first, with the total for the pager. `status` is the staff one (kinds.staffStatus): `draft` = waiting
   * for the accountant, `approved` = ready to be sent. `ownerId` limits a sales employee to their own customers.
   */
  async staffList(f: { status?: string; ownerId?: string | null; open?: boolean; q?: string; overdue?: boolean; kind?: string; page?: number; size?: number }) {
    const size = f.size ?? PAGE_SIZE;
    const db = await getDb();
    const conds: SQL[] = [];
    if (f.ownerId) conds.push(eq(s.customers.ownerId, f.ownerId));
    if (f.status === 'draft' || f.status === 'approved') conds.push(eq(s.invoices.status, 'draft'), f.status === 'draft' ? isNull(s.invoices.approvedAt) : isNotNull(s.invoices.approvedAt));
    else if (f.status) conds.push(eq(s.invoices.status, f.status));
    if (f.open) conds.push(inArray(s.invoices.status, OPEN));
    if (f.kind) conds.push(eq(s.invoices.kind, f.kind));
    if (f.overdue) conds.push(inArray(s.invoices.status, OPEN), sql`${s.invoices.dueDate} < now()`);
    const found = qWhere(f.q, [s.invoices.invoiceNo, s.orders.orderNo, s.customers.fullName, s.customers.companyName, s.customers.accountCode], { phone: [s.customers.phone] });
    if (found) conds.push(found);
    const where = conds.length ? and(...conds) : undefined;
    const [rows, [{ n }]] = await Promise.all([
      db.select({ ...listCols, approvedAt: s.invoices.approvedAt, customerName: s.customers.fullName, companyName: s.customers.companyName, accountCode: s.customers.accountCode, country: s.customers.country })
        .from(s.invoices).innerJoin(s.orders, eq(s.orders.id, s.invoices.orderId)).innerJoin(s.customers, eq(s.customers.id, s.invoices.customerId))
        .where(where).orderBy(desc(s.invoices.issuedAt), desc(s.invoices.id)).limit(size).offset(((f.page ?? 1) - 1) * size),
      db.select({ n: count() }).from(s.invoices).innerJoin(s.orders, eq(s.orders.id, s.invoices.orderId)).innerJoin(s.customers, eq(s.customers.id, s.invoices.customerId)).where(where),
    ]);
    return { rows: rows.map((r) => ({ ...r, status: staffStatus(r) })), total: n };
  },

  async staffCounts(ownerId?: string | null) {
    const db = await getDb();
    const mine = ownerId ? sql`and customer_id in (select id from customers where owner_id = ${ownerId}::uuid)` : sql``;
    const r = await db.execute(sql`
      select
        (select count(*)::int from invoices where status in ('unpaid','partially_paid') ${mine}) as open,
        (select count(*)::int from invoices where status in ('unpaid','partially_paid') and due_date < now() ${mine}) as overdue,
        (select count(*)::int from invoices where status = 'draft' and approved_at is null ${mine}) as drafts,
        (select count(*)::int from invoices where status = 'draft' and approved_at is not null ${mine}) as approved,
        (select count(*)::int from payments where status = 'pending' and method in ('bank_transfer','wechat','alipay')) as transfers`);
    return r.rows[0] as { open: number; overdue: number; drafts: number; approved: number; transfers: number };
  },

  /** Names of the employees on an invoice: who asked for it, approved it and sent it. */
  async people(i: { createdBy: string | null; approvedBy: string | null; sentBy: string | null }) {
    const ids = [i.createdBy, i.approvedBy, i.sentBy].filter((x): x is string => !!x);
    if (!ids.length) return {} as Record<string, string>;
    const db = await getDb();
    const rows = await db.select({ id: s.staffUsers.id, name: s.staffUsers.name }).from(s.staffUsers).where(inArray(s.staffUsers.id, ids));
    return Object.fromEntries(rows.map((r) => [r.id, r.name])) as Record<string, string>;
  },

  /** Number of the container a pre-arrival shipping invoice was drafted for. */
  async containerNo(id: string) {
    const db = await getDb();
    const [c] = await db.select({ number: s.containers.number }).from(s.containers).where(eq(s.containers.id, id)).limit(1);
    return c?.number ?? null;
  },

  /**
   * One page of payments of every method (bank transfer, cash, other), with the total for the pager: those waiting for review
   * first (oldest first), then the rest newest first.
   * `q` looks in the invoice and order numbers, the customer (name, company, account code, phone), the amount and the note.
   */
  async paymentsList(f: { status?: string; q?: string; page?: number; size?: number }) {
    const size = f.size ?? PAGE_SIZE;
    const db = await getDb();
    const where = and(f.status ? eq(s.payments.status, f.status) : undefined,
      qWhere(f.q, [s.invoices.invoiceNo, s.orders.orderNo, s.customers.fullName, s.customers.companyName, s.customers.accountCode, sql`${s.payments.amount}::text`, sql`coalesce(${s.payments.reviewNote}, '')`], { phone: [s.customers.phone] }));
    const [rows, [{ n }]] = await Promise.all([
      db.select({ payment: s.payments, invoiceNo: s.invoices.invoiceNo, orderNo: s.orders.orderNo, customerName: s.customers.fullName, companyName: s.customers.companyName, accountCode: s.customers.accountCode })
        .from(s.payments).innerJoin(s.invoices, eq(s.invoices.id, s.payments.invoiceId)).innerJoin(s.orders, eq(s.orders.id, s.invoices.orderId)).innerJoin(s.customers, eq(s.customers.id, s.payments.customerId))
        .where(where)
        .orderBy(sql`${s.payments.status} <> 'pending'`, sql`case when ${s.payments.status} = 'pending' then ${s.payments.createdAt} end asc`, desc(s.payments.createdAt), asc(s.payments.id))
        .limit(size).offset(((f.page ?? 1) - 1) * size),
      db.select({ n: count() }).from(s.payments).innerJoin(s.invoices, eq(s.invoices.id, s.payments.invoiceId)).innerJoin(s.orders, eq(s.orders.id, s.invoices.orderId)).innerJoin(s.customers, eq(s.customers.id, s.payments.customerId)).where(where),
    ]);
    return { rows, total: n };
  },

  async paymentCounts() {
    const db = await getDb();
    const rows = await db.select({ status: s.payments.status, n: count() }).from(s.payments).groupBy(s.payments.status);
    return Object.fromEntries(rows.map((r) => [r.status, r.n])) as Record<string, number>;
  },

  /** One payment with its invoice, customer, receipt and the employee who recorded or reviewed it. */
  async paymentDetail(id: string) {
    const db = await getDb();
    const [r] = await db.select({
      payment: s.payments, invoiceNo: s.invoices.invoiceNo, invoiceTotal: s.invoices.total, invoicePaid: s.invoices.amountPaid, orderId: s.orders.id, orderNo: s.orders.orderNo,
      customerName: s.customers.fullName, companyName: s.customers.companyName, accountCode: s.customers.accountCode,
      receiptName: s.files.name, receiptMime: s.files.mime, staffName: s.staffUsers.name,
    })
      .from(s.payments)
      .innerJoin(s.invoices, eq(s.invoices.id, s.payments.invoiceId))
      .innerJoin(s.orders, eq(s.orders.id, s.invoices.orderId))
      .innerJoin(s.customers, eq(s.customers.id, s.payments.customerId))
      .leftJoin(s.files, eq(s.files.id, s.payments.receiptFileId))
      .leftJoin(s.staffUsers, eq(s.staffUsers.id, s.payments.reviewedBy))
      .where(eq(s.payments.id, id)).limit(1);
    return r ?? null;
  },

  async orderByNo(no: string) {
    const db = await getDb();
    const [o] = await db.select({ id: s.orders.id, orderNo: s.orders.orderNo, customerId: s.orders.customerId, status: s.orders.status, country: s.customers.country, ownerId: s.customers.ownerId })
      .from(s.orders).innerJoin(s.customers, eq(s.customers.id, s.orders.customerId)).where(eq(s.orders.orderNo, no.trim().toUpperCase())).limit(1);
    return o ?? null;
  },
};
