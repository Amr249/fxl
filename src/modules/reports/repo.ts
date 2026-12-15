import 'server-only';
import { and, asc, eq, gte, lt, lte, notInArray, sql, type SQL } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';

// All SQL of the finance reports. Amounts come back as numbers in their own currency; the service converts them.

const { invoices, payments, finEntries, finCategories, exchangeRates, customers } = s;

/** Saudi calendar day (YYYY-MM-DD) of a timestamp, whatever the session time zone is. */
const dayOf = (ts: SQL) => sql<string>`to_char((${ts} at time zone 'UTC') + interval '3 hours', 'YYYY-MM-DD')`;
/** The day an invoice counts as a sale: when it was sent to the customer (always after the accountant's approval). */
const invoiceAt = sql`${invoices.issuedAt}`;
const paymentAt = sql`coalesce(${payments.paidAt}, ${payments.createdAt})`;
const approvedInvoice = notInArray(invoices.status, ['draft', 'void']);
const iso = (d: Date) => d.toISOString();

export const reportsRepo = {
  /** Approved invoices of the range, summed per day, currency and kind. */
  async sales(from: Date, to: Date) {
    const db = await getDb();
    const day = dayOf(invoiceAt);
    const rows = await db.select({ day, currency: invoices.currency, kind: invoices.kind, amount: sql<string>`sum(${invoices.total})`, n: sql<number>`count(*)::int` })
      .from(invoices)
      .where(and(approvedInvoice, sql`${invoiceAt} >= ${iso(from)}::timestamptz`, sql`${invoiceAt} < ${iso(to)}::timestamptz`))
      .groupBy(day, invoices.currency, invoices.kind);
    return rows.map((r) => ({ ...r, amount: Number(r.amount) }));
  },

  /** Confirmed customer payments of the range, summed per day and currency. */
  async received(from: Date, to: Date) {
    const db = await getDb();
    const day = dayOf(paymentAt);
    const rows = await db.select({ day, currency: payments.currency, amount: sql<string>`sum(${payments.amount})`, n: sql<number>`count(*)::int` })
      .from(payments)
      .where(and(eq(payments.status, 'paid'), sql`${paymentAt} >= ${iso(from)}::timestamptz`, sql`${paymentAt} < ${iso(to)}::timestamptz`))
      .groupBy(day, payments.currency);
    return rows.map((r) => ({ ...r, amount: Number(r.amount) }));
  },

  /** Approved revenue and expense entries of the days, in dollars, summed per day, kind and category. */
  async entries(fromDay: string, toDay: string) {
    const db = await getDb();
    const rows = await db.select({ day: finEntries.day, kind: finEntries.kind, categoryId: finEntries.categoryId, usd: sql<string>`sum(${finEntries.amountUsd})` })
      .from(finEntries)
      .where(and(eq(finEntries.status, 'approved'), gte(finEntries.day, fromDay), lte(finEntries.day, toDay)))
      .groupBy(finEntries.day, finEntries.kind, finEntries.categoryId);
    return rows.map((r) => ({ ...r, day: String(r.day).slice(0, 10), usd: Number(r.usd) }));
  },

  async categories() {
    const db = await getDb();
    return db.select({ id: finCategories.id, kind: finCategories.kind, nameAr: finCategories.nameAr, nameEn: finCategories.nameEn }).from(finCategories);
  },

  /**
   * What customers still owed at `end`: today's open balance of every approved invoice dated before `end`,
   * plus the payments confirmed at or after `end` (they had not arrived yet). Summed per invoice day and currency;
   * `overdue` marks the invoices whose due date had passed at `cutoff`.
   */
  async openBalances(end: Date, cutoff: Date) {
    const db = await getDb();
    const r = await db.execute(sql`
      select x.day, x.currency, x.overdue, sum(x.balance)::text as amount, count(*)::int as n
      from (
        select to_char((i.issued_at at time zone 'UTC') + interval '3 hours', 'YYYY-MM-DD') as day,
          i.currency,
          (i.due_date is not null and i.due_date < ${iso(cutoff)}::timestamptz) as overdue,
          i.total - i.amount_paid + coalesce((
            select sum(p.amount) from payments p
            where p.invoice_id = i.id and p.status = 'paid' and coalesce(p.paid_at, p.created_at) >= ${iso(end)}::timestamptz
          ), 0) as balance
        from invoices i
        where i.status not in ('draft', 'void') and i.issued_at < ${iso(end)}::timestamptz
      ) x
      where x.balance > 0
      group by x.day, x.currency, x.overdue
    `);
    return (r.rows as { day: string; currency: string; overdue: boolean; amount: string; n: number }[])
      .map((x) => ({ day: x.day, currency: x.currency, overdue: x.overdue === true, amount: Number(x.amount), n: Number(x.n) }));
  },

  /** Every rate the accountant entered, oldest first (a small table: a few currencies per day). */
  async rates() {
    const db = await getDb();
    const rows = await db.select({ day: exchangeRates.day, currency: exchangeRates.currency, rate: exchangeRates.rateUsd }).from(exchangeRates).orderBy(asc(exchangeRates.day));
    return rows.map((r) => ({ day: String(r.day).slice(0, 10), currency: r.currency, rate: Number(r.rate) }));
  },

  /** The documents of one range, for the daily report. */
  async invoiceList(from: Date, to: Date) {
    const db = await getDb();
    const rows = await db.select({ id: invoices.id, invoiceNo: invoices.invoiceNo, customer: customers.fullName, kind: invoices.kind, status: invoices.status, currency: invoices.currency, total: invoices.total, amountPaid: invoices.amountPaid })
      .from(invoices).innerJoin(customers, eq(customers.id, invoices.customerId))
      .where(and(approvedInvoice, sql`${invoiceAt} >= ${iso(from)}::timestamptz`, sql`${invoiceAt} < ${iso(to)}::timestamptz`))
      .orderBy(asc(invoices.invoiceNo)).limit(500);
    return rows.map((r) => ({ ...r, total: Number(r.total), amountPaid: Number(r.amountPaid) }));
  },
  async paymentList(from: Date, to: Date) {
    const db = await getDb();
    const rows = await db.select({ id: payments.id, invoiceNo: invoices.invoiceNo, customer: customers.fullName, method: payments.method, currency: payments.currency, amount: payments.amount })
      .from(payments).innerJoin(invoices, eq(invoices.id, payments.invoiceId)).innerJoin(customers, eq(customers.id, payments.customerId))
      .where(and(eq(payments.status, 'paid'), sql`${paymentAt} >= ${iso(from)}::timestamptz`, sql`${paymentAt} < ${iso(to)}::timestamptz`))
      .orderBy(asc(paymentAt)).limit(500);
    return rows.map((r) => ({ ...r, amount: Number(r.amount) }));
  },
  async entryList(fromDay: string, toDay: string) {
    const db = await getDb();
    const rows = await db.select({
      id: finEntries.id, entryNo: finEntries.entryNo, kind: finEntries.kind, categoryId: finEntries.categoryId, description: finEntries.description, party: finEntries.party,
      currency: finEntries.currency, amount: finEntries.amount, usd: finEntries.amountUsd,
    }).from(finEntries)
      .where(and(eq(finEntries.status, 'approved'), gte(finEntries.day, fromDay), lte(finEntries.day, toDay)))
      .orderBy(asc(finEntries.entryNo)).limit(500);
    return rows.map((r) => ({ ...r, amount: Number(r.amount), usd: Number(r.usd) }));
  },

  /** The accountant's home numbers, one round trip. Overdue invoices come back per day and currency for conversion. */
  async home(dayStart: Date, dayEnd: Date, now: Date) {
    const db = await getDb();
    const [counts, overdue, today] = await Promise.all([
      db.execute(sql`
        select
          (select count(*)::int from invoices where status = 'draft' and approved_at is null) as "drafts",
          (select count(*)::int from payments where method in ('bank_transfer','wechat','alipay') and status = 'pending') as "receipts",
          (select count(*)::int from fin_entries where status = 'pending') as "pendingExpenses"
      `),
      db.select({ day: dayOf(invoiceAt), currency: invoices.currency, amount: sql<string>`sum(${invoices.total} - ${invoices.amountPaid})`, n: sql<number>`count(*)::int` })
        .from(invoices)
        .where(and(sql`${invoices.status} in ('unpaid', 'partially_paid')`, lt(invoices.dueDate, now), sql`${invoices.total} > ${invoices.amountPaid}`))
        .groupBy(dayOf(invoiceAt), invoices.currency),
      db.select({ day: dayOf(paymentAt), currency: payments.currency, amount: sql<string>`sum(${payments.amount})` })
        .from(payments)
        .where(and(eq(payments.status, 'paid'), sql`${paymentAt} >= ${iso(dayStart)}::timestamptz`, sql`${paymentAt} < ${iso(dayEnd)}::timestamptz`))
        .groupBy(dayOf(paymentAt), payments.currency),
    ]);
    const c = counts.rows[0] as { drafts: number; receipts: number; pendingExpenses: number };
    return {
      drafts: Number(c.drafts), receipts: Number(c.receipts), pendingExpenses: Number(c.pendingExpenses),
      overdue: overdue.map((r) => ({ day: r.day, currency: r.currency, amount: Number(r.amount), n: Number(r.n) })),
      today: today.map((r) => ({ day: r.day, currency: r.currency, amount: Number(r.amount) })),
    };
  },
};
