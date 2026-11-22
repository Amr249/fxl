import 'server-only';
import { and, asc, count, desc, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';

export type Db = Awaited<ReturnType<typeof getDb>>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type Conn = Db | Tx;

export type InvoiceTab = 'unpaid' | 'paid' | 'all';
const OPEN = ['unpaid', 'partially_paid'];

const listCols = {
  id: s.invoices.id, invoiceNo: s.invoices.invoiceNo, orderId: s.invoices.orderId, orderNo: s.orders.orderNo, currency: s.invoices.currency,
  total: s.invoices.total, amountPaid: s.invoices.amountPaid, status: s.invoices.status, dueDate: s.invoices.dueDate, issuedAt: s.invoices.issuedAt,
};

export const billingRepo = {
  async invoiceNoExists(db: Conn, no: string) {
    const [r] = await db.select({ n: count() }).from(s.invoices).where(eq(s.invoices.invoiceNo, no));
    return r.n > 0;
  },

  // ---------------------------------------------------------------- customer
  async listForCustomer(customerId: string, tab: InvoiceTab) {
    const db = await getDb();
    const conds: SQL[] = [eq(s.invoices.customerId, customerId)];
    if (tab === 'unpaid') conds.push(inArray(s.invoices.status, OPEN));
    if (tab === 'paid') conds.push(eq(s.invoices.status, 'paid'));
    return db.select(listCols).from(s.invoices).innerJoin(s.orders, eq(s.orders.id, s.invoices.orderId))
      .where(and(...conds)).orderBy(desc(s.invoices.issuedAt)).limit(300);
  },

  async customerKpis(customerId: string) {
    const db = await getDb();
    const r = await db.execute(sql`
      select currency,
        coalesce(sum(case when status in ('unpaid','partially_paid') then total - amount_paid else 0 end), 0)::text as due,
        count(*) filter (where status in ('unpaid','partially_paid'))::int as open,
        count(*) filter (where status in ('unpaid','partially_paid') and due_date < now())::int as overdue
      from invoices where customer_id = ${customerId} group by currency`);
    const paid = await db.execute(sql`
      select p.currency, coalesce(sum(p.amount), 0)::text as paid from payments p
      where p.customer_id = ${customerId} and p.status = 'paid' and date_trunc('year', coalesce(p.paid_at, p.created_at)) = date_trunc('year', now())
      group by p.currency`);
    return {
      byCurrency: r.rows as { currency: string; due: string; open: number; overdue: number }[],
      paidYear: paid.rows as { currency: string; paid: string }[],
    };
  },

  /** Invoice with bill-to, lines and payments. Pass customerId to restrict to the owner. */
  async detail(id: string, customerId?: string) {
    const db = await getDb();
    const [r] = await db.select({ invoice: s.invoices, orderNo: s.orders.orderNo, orderStatus: s.orders.status, customer: s.customers })
      .from(s.invoices).innerJoin(s.orders, eq(s.orders.id, s.invoices.orderId)).innerJoin(s.customers, eq(s.customers.id, s.invoices.customerId))
      .where(customerId ? and(eq(s.invoices.id, id), eq(s.invoices.customerId, customerId)) : eq(s.invoices.id, id)).limit(1);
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
      .where(and(eq(s.payments.invoiceId, invoiceId), eq(s.payments.status, 'pending'), eq(s.payments.method, 'bank_transfer')));
    return r.n;
  },
  async paidSum(db: Conn, invoiceId: string) {
    const [r] = await db.select({ n: sql<string>`coalesce(sum(${s.payments.amount}), 0)::text` }).from(s.payments)
      .where(and(eq(s.payments.invoiceId, invoiceId), eq(s.payments.status, 'paid')));
    return Number(r.n);
  },

  // ---------------------------------------------------------------- staff
  async staffList(f: { status?: string; q?: string; overdue?: boolean }) {
    const db = await getDb();
    const conds: SQL[] = [];
    if (f.status) conds.push(eq(s.invoices.status, f.status));
    if (f.overdue) conds.push(inArray(s.invoices.status, OPEN), sql`${s.invoices.dueDate} < now()`);
    if (f.q) {
      const q = `%${f.q.replace(/[%_]/g, '')}%`;
      conds.push(or(ilike(s.invoices.invoiceNo, q), ilike(s.orders.orderNo, q), ilike(s.customers.fullName, q), ilike(s.customers.companyName, q), ilike(s.customers.accountCode, q))!);
    }
    return db.select({ ...listCols, customerName: s.customers.fullName, companyName: s.customers.companyName, accountCode: s.customers.accountCode, country: s.customers.country })
      .from(s.invoices).innerJoin(s.orders, eq(s.orders.id, s.invoices.orderId)).innerJoin(s.customers, eq(s.customers.id, s.invoices.customerId))
      .where(conds.length ? and(...conds) : undefined).orderBy(desc(s.invoices.issuedAt)).limit(300);
  },

  async staffCounts() {
    const db = await getDb();
    const r = await db.execute(sql`
      select
        (select count(*)::int from invoices where status in ('unpaid','partially_paid')) as open,
        (select count(*)::int from invoices where status in ('unpaid','partially_paid') and due_date < now()) as overdue,
        (select count(*)::int from payments where status = 'pending' and method = 'bank_transfer') as transfers`);
    return r.rows[0] as { open: number; overdue: number; transfers: number };
  },

  async transferQueue(status: 'pending' | 'reviewed') {
    const db = await getDb();
    return db.select({
      payment: s.payments, invoiceNo: s.invoices.invoiceNo, invoiceTotal: s.invoices.total, invoicePaid: s.invoices.amountPaid, orderNo: s.orders.orderNo,
      customerName: s.customers.fullName, companyName: s.customers.companyName, accountCode: s.customers.accountCode, country: s.customers.country,
      receiptName: s.files.name, receiptMime: s.files.mime,
    })
      .from(s.payments)
      .innerJoin(s.invoices, eq(s.invoices.id, s.payments.invoiceId))
      .innerJoin(s.orders, eq(s.orders.id, s.invoices.orderId))
      .innerJoin(s.customers, eq(s.customers.id, s.payments.customerId))
      .leftJoin(s.files, eq(s.files.id, s.payments.receiptFileId))
      .where(and(eq(s.payments.method, 'bank_transfer'), status === 'pending' ? eq(s.payments.status, 'pending') : inArray(s.payments.status, ['paid', 'rejected'])))
      .orderBy(status === 'pending' ? asc(s.payments.createdAt) : desc(s.payments.createdAt))
      .limit(status === 'pending' ? 200 : 30);
  },

  async orderByNo(no: string) {
    const db = await getDb();
    const [o] = await db.select({ id: s.orders.id, orderNo: s.orders.orderNo, customerId: s.orders.customerId, status: s.orders.status, country: s.customers.country })
      .from(s.orders).innerJoin(s.customers, eq(s.customers.id, s.orders.customerId)).where(eq(s.orders.orderNo, no.trim().toUpperCase())).limit(1);
    return o ?? null;
  },
};
