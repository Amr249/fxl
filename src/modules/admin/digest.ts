import 'server-only';
import { and, count, eq, lt, ne, sql } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { fill } from '@/lib/i18n';
import { lateContainersCount } from '@/modules/containers/repo';
import { ksaDay } from '@/modules/crm/dates';
import { pendingExpenseCount } from '@/modules/finance/service';
import { notifyStaff } from '@/modules/notify';
import { pendingApprovalCount } from '@/modules/quotes/service';
import { addDays, financeReport } from '@/modules/reports/service';
import { tasksDict, taskTitle } from '@/modules/tasks/i18n';
import { tasksRepo, taskToday } from '@/modules/tasks/repo';
import { adminDict } from './i18n';
import { IDLE_DAYS, neglectSummary } from './neglect';

// The owner's daily summary: built once, sent to every active admin as a personal staff notification
// (their email today; their WhatsApp number when they have no email, once WhatsApp is configured).
// The cron route /api/cron/daily-summary runs it at 05:00 UTC (08:00 in Saudi Arabia), see src/worker.ts.

const { customers, orders, outbox, staffTasks, staffUsers } = schema;
export const DAILY_SUMMARY_EVENT = 'admin.daily_summary';

const ts = (day: string) => sql`${`${day}T00:00:00+03:00`}::timestamptz`; // Saudi midnight that starts the day
const money = (n: number) => `${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;

/** The figures of the summary. Days are Saudi calendar days. */
export async function dailySummary() {
  const db = await getDb();
  const today = ksaDay(new Date());
  const yesterday = addDays(today, -1);
  const tomorrow = addDays(today, 1);
  const orderAt = sql`coalesce(${orders.submittedAt}, ${orders.createdAt})`;
  const [taskCount, topTasks, neglect, [o], [c], report, lateContainers, quoteApprovals, expenseApprovals] = await Promise.all([
    db.select({ n: count() }).from(staffTasks).where(and(ne(staffTasks.status, 'done'), lt(staffTasks.dueOn, taskToday()))).then((r) => r[0]?.n ?? 0),
    tasksRepo.overdueAll(5),
    neglectSummary(5),
    db.select({
      yesterday: sql<number>`(count(*) filter (where ${orderAt} >= ${ts(yesterday)} and ${orderAt} < ${ts(today)}))::int`,
      today: sql<number>`(count(*) filter (where ${orderAt} >= ${ts(today)} and ${orderAt} < ${ts(tomorrow)}))::int`,
    }).from(orders).where(ne(orders.status, 'draft')),
    db.select({ n: count() }).from(customers).where(sql`${customers.createdAt} >= ${ts(yesterday)} and ${customers.createdAt} < ${ts(today)}`),
    financeReport('daily', yesterday),
    lateContainersCount(), pendingApprovalCount(), pendingExpenseCount(),
  ]);
  return {
    day: today, yesterday,
    /** Every open task past its day, follow-up tasks included (the same set as the dashboard card). */
    overdueTasks: { count: taskCount, top: topTasks.map((t) => ({ id: t.id, kind: t.kind, title: t.title, customer: t.customer, assignee: t.assignee, dueOn: t.dueOn })) },
    noFollowUp: neglect.counts.noFollowUp, unassigned: neglect.counts.unassigned,
    newOrders: { yesterday: Number(o?.yesterday ?? 0), today: Number(o?.today ?? 0) },
    /** Approved invoices issued yesterday, in dollars; `unconverted` lists what had no exchange rate. */
    sales: { usd: report.totals.sales.usd, count: report.totals.salesCount, unconverted: report.totals.sales.unconverted },
    newCustomers: c?.n ?? 0,
    lateContainers,
    approvals: { quotes: quoteApprovals, expenses: expenseApprovals, total: quoteApprovals + expenseApprovals },
  };
}
export type DailySummary = Awaited<ReturnType<typeof dailySummary>>;

/** The message: one line per figure (the email), and one compact string for the WhatsApp `staff_alert` template (500 characters at most). */
export function summaryText(s: DailySummary, locale = 'ar') {
  const d = adminDict(locale).digest;
  const td = tasksDict(locale);
  const figures = [
    fill(d.overdueTasks, { n: s.overdueTasks.count }),
    fill(d.noFollowUp, { days: IDLE_DAYS, n: s.noFollowUp }),
    fill(d.unassigned, { n: s.unassigned }),
    fill(d.orders, s.newOrders),
    fill(d.sales, { amount: money(s.sales.usd), n: s.sales.count }),
    ...(s.sales.unconverted.length ? [fill(d.salesUnconverted, { list: s.sales.unconverted.map((u) => `${u.amount} ${u.currency}`).join(', ') })] : []),
    fill(d.newCustomers, { n: s.newCustomers }),
    fill(d.lateContainers, { n: s.lateContainers }),
    fill(d.approvals, { n: s.approvals.total, quotes: s.approvals.quotes, expenses: s.approvals.expenses }),
  ];
  const tasks = s.overdueTasks.top.map((t) => fill(d.taskLine, { title: taskTitle(td, t).slice(0, 80), assignee: t.assignee, due: t.dueOn }));
  return {
    lines: [fill(d.day, { day: s.day }), figures[0], ...tasks, ...figures.slice(1)],
    details: [fill(d.day, { day: s.day }), ...figures].join(' · ').slice(0, 500),
  };
}

/**
 * Queues the summary. The scheduled run (no `onlyStaffId`) sends to every active admin once per Saudi day: an admin
 * who already has today's row in the outbox is skipped, so a second run the same day sends nothing.
 * With `onlyStaffId` (the "send it to me now" button) it goes to that admin alone, every time it is asked for.
 */
export async function sendDailySummary(opts: { onlyStaffId?: string } = {}) {
  const summary = await dailySummary();
  const { lines, details } = summaryText(summary);
  const db = await getDb();
  const manual = !!opts.onlyStaffId;
  const queued = await db.transaction(async (tx) => {
    // two runs at the same moment: the second waits here, then finds the first one's rows
    if (!manual) await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${DAILY_SUMMARY_EVENT}))`);
    const admins = await tx.select({ id: staffUsers.id }).from(staffUsers)
      .where(and(eq(staffUsers.role, 'admin'), eq(staffUsers.status, 'active'), manual ? eq(staffUsers.id, opts.onlyStaffId!) : undefined));
    const done = manual ? new Set<string>() : new Set((await tx.select({ staffId: sql<string>`${outbox.payload}->>'staffId'` }).from(outbox)
      .where(and(eq(outbox.event, DAILY_SUMMARY_EVENT), sql`${outbox.payload}->>'day' = ${summary.day}`, sql`${outbox.payload}->>'manual' is null`))).map((r) => r.staffId));
    const to = admins.filter((a) => !done.has(a.id));
    for (const a of to) await notifyStaff(tx, DAILY_SUMMARY_EVENT, { staffId: a.id, day: summary.day, lines, details, ...(manual ? { manual: true } : {}) });
    return to.length;
  });
  return { day: summary.day, queued };
}
