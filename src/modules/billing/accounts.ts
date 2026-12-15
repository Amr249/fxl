import 'server-only';
import { and, asc, count, eq, ilike, inArray, isNull, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { isDay, ksaDay, round2 } from '@/modules/finance/fx';

// The accountant's view of customers: account balances, the statement and overdue debts with aging.
// Drafts and void invoices are never counted. Amounts stay in the invoice currency; nothing is converted.

const { invoices, payments, customers, orders } = s;
const OPEN = ['unpaid', 'partially_paid'];
const counted = () => notInArray(invoices.status, ['draft', 'void']);
const DAY = 86_400_000;

export type AccountCustomer = { id: string; fullName: string; companyName: string | null; accountCode: string; country: string; phone: string };
export type AccountMoney = { currency: string; invoiced: number; paid: number; remaining: number; invoices: number; overdue: number };

/** Every customer that has invoices, with invoiced / paid / remaining per currency. */
export async function accountsList(q?: string): Promise<{ rows: { customer: AccountCustomer; money: AccountMoney[] }[]; totals: AccountMoney[] }> {
  const db = await getDb();
  const conds: SQL[] = [counted()];
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, '')}%`;
    conds.push(or(ilike(customers.fullName, like), ilike(customers.companyName, like), ilike(customers.accountCode, like), ilike(customers.phone, like))!);
  }
  const rows = await db.select({
    id: customers.id, fullName: customers.fullName, companyName: customers.companyName, accountCode: customers.accountCode, country: customers.country, phone: customers.phone,
    currency: invoices.currency,
    invoiced: sql<string>`sum(${invoices.total})::text`,
    paid: sql<string>`sum(${invoices.amountPaid})::text`,
    n: count(),
    overdue: sql<number>`(count(*) filter (where ${invoices.status} in ('unpaid','partially_paid') and ${invoices.dueDate} < now()))::int`,
  }).from(invoices).innerJoin(customers, eq(customers.id, invoices.customerId))
    .where(and(...conds)).groupBy(customers.id, invoices.currency).orderBy(asc(customers.fullName), asc(invoices.currency)).limit(3000);

  const map = new Map<string, { customer: AccountCustomer; money: AccountMoney[] }>();
  const totals = new Map<string, AccountMoney>();
  for (const r of rows) {
    const m: AccountMoney = { currency: r.currency, invoiced: Number(r.invoiced), paid: Number(r.paid), remaining: round2(Number(r.invoiced) - Number(r.paid)), invoices: r.n, overdue: Number(r.overdue) };
    const e = map.get(r.id) ?? { customer: { id: r.id, fullName: r.fullName, companyName: r.companyName, accountCode: r.accountCode, country: r.country, phone: r.phone }, money: [] };
    e.money.push(m);
    map.set(r.id, e);
    const t = totals.get(r.currency) ?? { currency: r.currency, invoiced: 0, paid: 0, remaining: 0, invoices: 0, overdue: 0 };
    totals.set(r.currency, { currency: r.currency, invoiced: round2(t.invoiced + m.invoiced), paid: round2(t.paid + m.paid), remaining: round2(t.remaining + m.remaining), invoices: t.invoices + m.invoices, overdue: t.overdue + m.overdue });
  }
  return { rows: [...map.values()], totals: [...totals.values()] };
}

export async function accountCustomer(id: string): Promise<AccountCustomer | null> {
  const db = await getDb();
  const [c] = await db.select({ id: customers.id, fullName: customers.fullName, companyName: customers.companyName, accountCode: customers.accountCode, country: customers.country, phone: customers.phone })
    .from(customers).where(eq(customers.id, id)).limit(1);
  return c ?? null;
}

export type StatementRow = {
  key: string; at: Date; type: 'invoice' | 'payment'; invoiceId: string; invoiceNo: string; orderNo: string;
  kind: string | null; method: string | null; debit: number; credit: number; balance: number;
};
export type StatementBlock = { currency: string; opening: number; rows: StatementRow[]; debit: number; credit: number; closing: number };

/** `from` / `to` of the statement filter: valid Saudi days or undefined. */
export const statementRange = (from?: string, to?: string) => {
  const f = from && isDay(from) ? from : undefined;
  const t = to && isDay(to) ? to : undefined;
  return f && t && f > t ? { from: t, to: f } : { from: f, to: t };
};

/**
 * Statement of one customer, one block per currency: invoices are debits (on the issue date), confirmed payments are
 * credits (on the payment date), oldest first, with the running balance. With `from`, everything before it is summed
 * into the opening balance. Days are Saudi calendar days.
 */
export async function statement(customerId: string, range: { from?: string; to?: string } = {}): Promise<StatementBlock[]> {
  const db = await getDb();
  const [inv, pay] = await Promise.all([
    db.select({ id: invoices.id, invoiceNo: invoices.invoiceNo, kind: invoices.kind, total: invoices.total, currency: invoices.currency, issuedAt: invoices.issuedAt, orderNo: orders.orderNo })
      .from(invoices).innerJoin(orders, eq(orders.id, invoices.orderId)).where(and(eq(invoices.customerId, customerId), counted())),
    db.select({ id: payments.id, amount: payments.amount, currency: payments.currency, method: payments.method, paidAt: payments.paidAt, createdAt: payments.createdAt, invoiceId: invoices.id, invoiceNo: invoices.invoiceNo, orderNo: orders.orderNo })
      .from(payments).innerJoin(invoices, eq(invoices.id, payments.invoiceId)).innerJoin(orders, eq(orders.id, invoices.orderId))
      .where(and(eq(invoices.customerId, customerId), eq(payments.status, 'paid'), counted())),
  ]);
  type Entry = Omit<StatementRow, 'balance'> & { currency: string };
  const entries: Entry[] = [
    ...inv.map((i) => ({ key: `i-${i.id}`, at: new Date(i.issuedAt), type: 'invoice' as const, invoiceId: i.id, invoiceNo: i.invoiceNo, orderNo: i.orderNo, kind: i.kind, method: null, debit: Number(i.total), credit: 0, currency: i.currency })),
    ...pay.map((p) => ({ key: `p-${p.id}`, at: new Date(p.paidAt ?? p.createdAt), type: 'payment' as const, invoiceId: p.invoiceId, invoiceNo: p.invoiceNo, orderNo: p.orderNo, kind: null, method: p.method, debit: 0, credit: Number(p.amount), currency: p.currency })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime() || (a.type === b.type ? 0 : a.type === 'invoice' ? -1 : 1));

  const blocks = new Map<string, StatementBlock>();
  for (const e of entries) {
    const day = ksaDay(e.at);
    if (range.to && day > range.to) continue;
    const b = blocks.get(e.currency) ?? { currency: e.currency, opening: 0, rows: [], debit: 0, credit: 0, closing: 0 };
    blocks.set(e.currency, b);
    b.closing = round2(b.closing + e.debit - e.credit);
    if (range.from && day < range.from) { b.opening = b.closing; continue; }
    b.debit = round2(b.debit + e.debit);
    b.credit = round2(b.credit + e.credit);
    b.rows.push({ key: e.key, at: e.at, type: e.type, invoiceId: e.invoiceId, invoiceNo: e.invoiceNo, orderNo: e.orderNo, kind: e.kind, method: e.method, debit: e.debit, credit: e.credit, balance: b.closing });
  }
  return [...blocks.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}

// ---------------------------------------------------------------- overdue debts

export const AGING = ['d30', 'd60', 'd90', 'd90p'] as const; // 1–30, 31–60, 61–90, over 90 days past the due date
export type AgingKey = (typeof AGING)[number];
export type Aging = Record<AgingKey, number> & { currency: string; total: number; invoices: number };
export type DebtInvoice = { id: string; invoiceNo: string; orderNo: string; kind: string; currency: string; dueDate: Date; days: number; total: number; balance: number; bucket: AgingKey };

const bucketOf = (days: number): AgingKey => (days <= 30 ? 'd30' : days <= 60 ? 'd60' : days <= 90 ? 'd90' : 'd90p');
const emptyAging = (currency: string): Aging => ({ currency, d30: 0, d60: 0, d90: 0, d90p: 0, total: 0, invoices: 0 });
const addTo = (m: Map<string, Aging>, i: DebtInvoice) => {
  const a = m.get(i.currency) ?? emptyAging(i.currency);
  a[i.bucket] = round2(a[i.bucket] + i.balance);
  a.total = round2(a.total + i.balance);
  a.invoices += 1;
  m.set(i.currency, a);
};

/** Unpaid and partly paid invoices past their due date, per customer, with the aging buckets per currency. Largest debts first. */
export async function overdueDebts(): Promise<{ customers: { customer: AccountCustomer; aging: Aging[]; invoices: DebtInvoice[]; oldest: number }[]; totals: Aging[] }> {
  const db = await getDb();
  const rows = await db.select({
    id: invoices.id, invoiceNo: invoices.invoiceNo, kind: invoices.kind, currency: invoices.currency, total: invoices.total, amountPaid: invoices.amountPaid, dueDate: invoices.dueDate, orderNo: orders.orderNo,
    customerId: customers.id, fullName: customers.fullName, companyName: customers.companyName, accountCode: customers.accountCode, country: customers.country, phone: customers.phone,
  }).from(invoices).innerJoin(orders, eq(orders.id, invoices.orderId)).innerJoin(customers, eq(customers.id, invoices.customerId))
    .where(and(inArray(invoices.status, OPEN), sql`${invoices.dueDate} < now()`)).orderBy(asc(invoices.dueDate)).limit(5000);

  const today = Date.parse(ksaDay());
  const map = new Map<string, { customer: AccountCustomer; aging: Map<string, Aging>; invoices: DebtInvoice[]; oldest: number }>();
  const totals = new Map<string, Aging>();
  for (const r of rows) {
    if (!r.dueDate) continue;
    const dueDate = new Date(r.dueDate);
    const days = Math.max(1, Math.round((today - Date.parse(ksaDay(dueDate))) / DAY));
    const balance = round2(Number(r.total) - Number(r.amountPaid));
    if (balance <= 0) continue;
    const i: DebtInvoice = { id: r.id, invoiceNo: r.invoiceNo, orderNo: r.orderNo, kind: r.kind, currency: r.currency, dueDate, days, total: Number(r.total), balance, bucket: bucketOf(days) };
    const e = map.get(r.customerId) ?? { customer: { id: r.customerId, fullName: r.fullName, companyName: r.companyName, accountCode: r.accountCode, country: r.country, phone: r.phone }, aging: new Map<string, Aging>(), invoices: [], oldest: 0 };
    e.invoices.push(i);
    e.oldest = Math.max(e.oldest, days);
    addTo(e.aging, i);
    addTo(totals, i);
    map.set(r.customerId, e);
  }
  const list = [...map.values()].map((e) => ({ ...e, aging: [...e.aging.values()] }))
    .sort((a, b) => b.oldest - a.oldest || a.customer.fullName.localeCompare(b.customer.fullName));
  return { customers: list, totals: [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency)) };
}

// ---------------------------------------------------------------- numbers for the accountant's home page

/** Drafts waiting for the accountant's review. */
export async function draftsAwaitingCount(): Promise<number> {
  const db = await getDb();
  const [r] = await db.select({ n: count() }).from(invoices).where(and(eq(invoices.status, 'draft'), isNull(invoices.approvedAt)));
  return r.n;
}

/** Overdue money per currency: how many invoices, how many customers, and the unpaid amount. */
export async function overdueTotals(): Promise<{ currency: string; invoices: number; customers: number; amount: number }[]> {
  const db = await getDb();
  const rows = await db.select({
    currency: invoices.currency, n: count(),
    customers: sql<number>`count(distinct ${invoices.customerId})::int`,
    amount: sql<string>`coalesce(sum(${invoices.total} - ${invoices.amountPaid}), 0)::text`,
  }).from(invoices).where(and(inArray(invoices.status, OPEN), sql`${invoices.dueDate} < now()`)).groupBy(invoices.currency).orderBy(asc(invoices.currency));
  return rows.map((r) => ({ currency: r.currency, invoices: r.n, customers: Number(r.customers), amount: Number(r.amount) }));
}
