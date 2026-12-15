import 'server-only';
import { desc, eq, inArray, ne, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { getDb, schema as s } from '@/db';
import { FILTER_STAGES } from '@/modules/containers/rules';
import { ksaDay, round2 } from '@/modules/finance/fx';
import type { OrderStatus } from '@/modules/orders/machine';
import { periodRange, type Range } from '@/modules/performance/period';
import { reportsRepo } from '@/modules/reports/repo';
import { addDays, financeReport, rateBook, tally } from '@/modules/reports/service';

// The owner's overview on the staff home page: a handful of aggregate queries, all run in parallel.

const { customers, staffUsers, orders, orderStatusHistory: history, containers } = s;

// Dates go in as text with a cast, so a computed expression compares the same way on every driver.
const within = (expr: SQL | AnyPgColumn, r: Range) => sql`(${expr} >= ${r.from.toISOString()}::timestamptz and ${expr} < ${r.to.toISOString()}::timestamptz)`;
const n = (cond: SQL) => sql<number>`(count(*) filter (where ${cond}))::int`.mapWith(Number);

/** An order that is still being worked on: submitted, and not finished, cancelled or refused by the customer. */
export const OPEN_ORDER_STATUSES: OrderStatus[] = ['awaiting_pricing', 'under_review', 'needs_action', 'quote_ready', 'accepted', 'processing'];
export const LATE_ORDER_DAYS = 7;
/**
 * The definition of a late order (the code had none before): an open order (see OPEN_ORDER_STATUSES)
 * whose status has not changed for LATE_ORDER_DAYS days or more. "Status changed" is the newest row of
 * order_status_history for the order, else the order's updatedAt. The count in `adminOverview` applies the same rule in SQL.
 */
export const isLateOrder = (o: { status: string; statusChangedAt: Date }, now = new Date()) =>
  (OPEN_ORDER_STATUSES as string[]).includes(o.status) && now.getTime() - o.statusChangedAt.getTime() >= LATE_ORDER_DAYS * 86_400_000;

/** AI score from which a customer counts as promising (the green badge, see aiTone). */
export const AI_HIGH = 70;

async function customerCounts(now: Date) {
  const db = await getDb();
  const [today, week, month] = [periodRange('today', now), periodRange('week', now), periodRange('month', now)];
  const inMonth = within(customers.createdAt, month);
  const [r] = await db.select({
    today: n(within(customers.createdAt, today)), week: n(within(customers.createdAt, week)), month: n(inMonth),
    unassigned: n(sql`${customers.ownerId} is null`),
    serious: n(sql`${inMonth} and ${customers.seriousness} = 'serious'`),
    notSerious: n(sql`${inMonth} and ${customers.seriousness} = 'not_serious'`),
    notRated: n(sql`${inMonth} and ${customers.seriousness} is null`),
    aiHigh: n(sql`${inMonth} and ${customers.aiScore} >= ${AI_HIGH}`),
  }).from(customers);
  return r;
}

async function newestCustomers(limit: number) {
  const db = await getDb();
  return db.select({
    id: customers.id, fullName: customers.fullName, companyName: customers.companyName, country: customers.country,
    seriousness: customers.seriousness, aiScore: customers.aiScore, createdAt: customers.createdAt, owner: staffUsers.name,
  }).from(customers).leftJoin(staffUsers, eq(staffUsers.id, customers.ownerId)).orderBy(desc(customers.createdAt)).limit(limit);
}

async function orderCounts(now: Date) {
  const db = await getDb();
  const [today, month] = [periodRange('today', now), periodRange('month', now)];
  // one pass over the history: the last status change of every order, and its last move to "completed"
  const h = db.select({
    orderId: history.orderId,
    changedAt: sql`max(${history.createdAt})`.as('status_changed_at'),
    doneAt: sql`max(${history.createdAt}) filter (where ${history.toStatus} = 'completed')`.as('status_done_at'),
  }).from(history).groupBy(history.orderId).as('h');
  const open = inArray(orders.status, OPEN_ORDER_STATUSES);
  const lateBefore = new Date(now.getTime() - LATE_ORDER_DAYS * 86_400_000).toISOString();
  const [r] = await db.select({
    today: n(within(orders.submittedAt, today)), month: n(within(orders.submittedAt, month)),
    completed: n(sql`${orders.status} = 'completed' and ${within(sql`coalesce(${h.doneAt}, ${orders.updatedAt})`, month)}`),
    open: n(open),
    late: n(sql`${open} and coalesce(${h.changedAt}, ${orders.updatedAt}) <= ${lateBefore}::timestamptz`), // isLateOrder, in SQL
  }).from(orders).leftJoin(h, eq(h.orderId, orders.id)).where(ne(orders.status, 'draft'));
  return r;
}

async function containerCounts(today: string) {
  const db = await getDb();
  const china = inArray(containers.status, FILTER_STAGES.china);
  const sea = inArray(containers.status, FILTER_STAGES.sea);
  const [r] = await db.select({
    china: n(china), sea: n(sea), arrived: n(inArray(containers.status, FILTER_STAGES.arrived)),
    late: n(sql`${china} and ${containers.prepDeadlineOn} < ${today}::date`), // same rule as isLate in containers/rules.ts
    etaPassed: n(sql`${sea} and ${containers.etaOn} < ${today}::date`), // still at sea after the expected arrival day
  }).from(containers);
  return r;
}

/** Today's sales, revenues, expenses and profit in dollars: the same rules as the finance report, for one Saudi day. */
async function financeToday(day: string) {
  const at = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) - 3 * 3_600_000); // Saudi midnight
  const [rates, sales, entries] = await Promise.all([reportsRepo.rates(), reportsRepo.sales(at(day), at(addDays(day, 1))), reportsRepo.entries(day, day)]);
  const t = tally(rateBook(rates));
  sales.forEach((r) => t.add(r.currency, r.amount, r.day));
  const sum = (kind: string) => entries.filter((e) => e.kind === kind).reduce((a, e) => a + e.usd, 0);
  const [salesUsd, expenses] = [t.done().usd, round2(sum('expense'))];
  const revenues = round2(salesUsd + sum('revenue'));
  return { sales: salesUsd, revenues, expenses, profit: round2(revenues - expenses) };
}

export type AdminOverviewData = Awaited<ReturnType<typeof adminOverview>>;

export async function adminOverview(now = new Date()) {
  const day = ksaDay(now);
  const [customerStats, newest, orderStats, containerStats, month, today] = await Promise.all([
    customerCounts(now), newestCustomers(6), orderCounts(now), containerCounts(day), financeReport('monthly', day), financeToday(day),
  ]);
  return { customers: customerStats, newest, orders: orderStats, containers: containerStats, finance: { month: month.totals, missingRates: month.missingRates, today } };
}
