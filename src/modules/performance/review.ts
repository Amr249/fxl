import 'server-only';
import { and, asc, desc, eq, gte, inArray, lt, ne, sql } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import type { StaffAiReview } from '@/db/schema/performance-ai';
import { ksaDay } from '@/modules/crm/dates';
import { errorRate, onTimeRate, OPS_COUNTS, opsKpisFor, pct } from './ops';
import { currentMonth, monthRange, monthsUpTo, periodRange, type Range } from './period';
import { commissionFor, KPI_COUNTS, kpisFor } from './service';

// The evaluation page of one employee (staff/performance/[id]): a month against the one before it, a six-month
// trend and the colleagues of the same role. Every figure is a number keyed by a metric name; money is one key per
// currency ("sales:USD"), so currencies are never added together.

const { customers, staffAiReviews: reviews, staffTasks: tasks, staffUsers } = s;
type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>['transaction']>[0]>[0];

/** null = nothing to measure (a rate with no base). */
export type Metrics = Record<string, number | null>;
export type Employee = { id: string; name: string; role: string; status: string; commissionRate: string };

const TASK_KEYS = ['tasksDone', 'tasksOnTime'];
const ROLE_KEYS: Record<string, readonly string[]> = { support: KPI_COUNTS, ops: [...OPS_COUNTS, 'errorRate', 'prepOnTime'] };
/** The main indicators of a role: the columns of the trend and of the comparison with colleagues. */
const MAIN: Record<string, string[]> = {
  support: ['newCustomers', 'quotes', 'confirmed', 'tasksDone'],
  ops: ['received', 'prepared', 'consolidated', 'tasksDone'],
};
export const mainKeys = (role: string) => MAIN[role] ?? TASK_KEYS;

const isMoney = (key: string) => key.includes(':');
export const metricUnit = (key: string): 'n' | 'pct' | 'money' => (isMoney(key) ? 'money' : ['errorRate', 'prepOnTime', 'tasksOnTime'].includes(key) ? 'pct' : 'n');
/** A data error rate going down is the good direction. */
export const lowerIsBetter = (key: string) => key === 'errorRate';
/** A currency with nothing in the month reads 0; a rate with no base stays empty. */
export const metricValue = (m: Metrics, key: string) => m[key] ?? (isMoney(key) ? 0 : null);

export const reviewRepo = {
  async employee(id: string): Promise<Employee | null> {
    const db = await getDb();
    const [u] = await db.select({ id: staffUsers.id, name: staffUsers.name, role: staffUsers.role, status: staffUsers.status, commissionRate: staffUsers.commissionRate })
      .from(staffUsers).where(eq(staffUsers.id, id)).limit(1);
    return u ?? null;
  },
  /** Active employees of a role. */
  async ofRole(role: string) {
    const db = await getDb();
    return db.select({ id: staffUsers.id, name: staffUsers.name }).from(staffUsers)
      .where(and(eq(staffUsers.role, role), eq(staffUsers.status, 'active'))).orderBy(asc(staffUsers.name));
  },
  /** Tasks given to the employee and closed in the period; on time = closed on or before the due day (Saudi days). */
  async tasksDone(r: Range, ids: string[]) {
    const db = await getDb();
    const doneDay = sql`((${tasks.doneAt} at time zone 'UTC') + interval '3 hours')::date`;
    return db.select({ staffId: tasks.assigneeId, n: sql<number>`count(*)::int`, onTime: sql<number>`(count(*) filter (where ${doneDay} <= ${tasks.dueOn}))::int` }).from(tasks)
      .where(and(inArray(tasks.assigneeId, ids), eq(tasks.status, 'done'), gte(tasks.doneAt, r.from), lt(tasks.doneAt, r.to))).groupBy(tasks.assigneeId);
  },
  /** Open tasks of the employee whose due day has passed. */
  async tasksOverdue(id: string) {
    const db = await getDb();
    const [x] = await db.select({ n: sql<number>`count(*)::int` }).from(tasks)
      .where(and(eq(tasks.assigneeId, id), ne(tasks.status, 'done'), lt(tasks.dueOn, ksaDay(new Date()))));
    return x?.n ?? 0;
  },
  /** Customers the sales employee is responsible for, and those of them whose follow-up day has passed. */
  async customersOf(id: string) {
    const db = await getDb();
    const today = periodRange('today').from.toISOString();
    const [x] = await db.select({ n: sql<number>`count(*)::int`, late: sql<number>`(count(*) filter (where ${customers.followUpAt} < ${today}::timestamptz))::int` })
      .from(customers).where(eq(customers.ownerId, id));
    return { customers: x?.n ?? 0, followUpsOverdue: x?.late ?? 0 };
  },

  // ---- AI analysis
  /** The stored analysis of the month; null when there is none (or the table is not there yet). */
  async aiReview(staffId: string, month: string) {
    try {
      const db = await getDb();
      const [x] = await db.select().from(reviews).where(and(eq(reviews.staffId, staffId), eq(reviews.month, month))).limit(1);
      return x ?? null;
    } catch (e) {
      console.error('[performance] ai review', e);
      return null;
    }
  },
  /** When the employee was last analysed, whatever the month (for the cooldown). */
  async lastAiReviewAt(staffId: string) {
    const db = await getDb();
    const [x] = await db.select({ at: reviews.createdAt }).from(reviews).where(eq(reviews.staffId, staffId)).orderBy(desc(reviews.createdAt)).limit(1);
    return x?.at ?? null;
  },
  async saveAiReview(tx: Tx, v: { staffId: string; month: string; locale: string; result: StaffAiReview; model: string | null; createdBy: string }) {
    const now = new Date();
    await tx.insert(reviews).values({ ...v, createdAt: now })
      .onConflictDoUpdate({ target: [reviews.staffId, reviews.month], set: { locale: v.locale, result: v.result, model: v.model, createdBy: v.createdBy, createdAt: now } });
  },
};

/** The figures of each given employee of one role for the period. */
async function metricsFor(role: string, ids: string[], r: Range): Promise<Map<string, Metrics>> {
  const [sales, ops, done] = await Promise.all([
    role === 'support' ? kpisFor(ids, r) : null,
    role === 'ops' ? opsKpisFor(ids, r) : null,
    reviewRepo.tasksDone(r, ids),
  ]);
  return new Map(ids.map((id) => {
    const m: Metrics = {};
    const k = sales?.get(id);
    if (k) {
      for (const f of KPI_COUNTS) m[f] = k[f];
      for (const [c, n] of Object.entries(k.sales)) m[`sales:${c}`] = n;
    }
    const o = ops?.get(id);
    if (o) {
      for (const f of OPS_COUNTS) m[f] = o[f];
      m.errorRate = errorRate(o);
      m.prepOnTime = onTimeRate(o);
    }
    const t = done.find((x) => x.staffId === id);
    m.tasksDone = t?.n ?? 0;
    m.tasksOnTime = pct(t?.onTime ?? 0, t?.n ?? 0);
    return [id, m];
  }));
}

/** Who comes first among colleagues: confirmed orders, then quotes, then new customers (sales); goods handled (operations); tasks closed (others). */
function score(role: string, m: Metrics): number[] {
  const v = (k: string) => m[k] ?? 0;
  if (role === 'support') return [v('confirmed'), v('quotes'), v('newCustomers')];
  if (role === 'ops') return [v('received') + v('prepared') + v('consolidated')];
  return [v('tasksDone')];
}
const ahead = (a: number[], b: number[]) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };

/** Everything the evaluation page shows for the employee and the month ("YYYY-MM"). */
export async function employeeReview(who: Employee, month: string) {
  const months = monthsUpTo(month, 6); // newest first: [selected, previous, …]
  const range = (ym: string) => monthRange(ym)!;
  const sales = who.role === 'support';
  const active = await reviewRepo.ofRole(who.role);
  const team = active.some((u) => u.id === who.id) ? active : [...active, { id: who.id, name: who.name }];

  const [teamNow, older, com, tasksOverdue, owned] = await Promise.all([
    metricsFor(who.role, team.map((u) => u.id), range(months[0])),
    Promise.all(months.slice(1).map((ym) => metricsFor(who.role, [who.id], range(ym)))),
    sales ? Promise.all([months[0], months[1]].map((ym) => commissionFor([who], range(ym)))) : null,
    reviewRepo.tasksOverdue(who.id),
    sales ? reviewRepo.customersOf(who.id) : null,
  ]);
  const byMonth = [teamNow.get(who.id)!, ...older.map((x) => x.get(who.id)!)];
  // the commission is the employee's own: it is on the two-month table only, never on the colleagues' rows
  com?.forEach((c, i) => { for (const [cur, n] of Object.entries(c.perStaff.get(who.id) ?? {})) byMonth[i][`commission:${cur}`] = n; });
  const [cur, prev] = byMonth;

  const money = (prefix: string) => [...new Set([cur, prev].flatMap((m) => Object.keys(m)).filter((k) => k.startsWith(prefix)))].sort();
  const keys = [...(ROLE_KEYS[who.role] ?? []), ...money('sales:'), ...money('commission:'), ...TASK_KEYS];

  const scores = new Map(team.map((u) => [u.id, score(who.role, teamNow.get(u.id)!)]));
  const colleagues = team.map((u) => ({ ...u, m: teamNow.get(u.id)!, rank: 1 + team.filter((o) => ahead(scores.get(o.id)!, scores.get(u.id)!)).length }))
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));

  // Average of the role for the selected month; a rate counts only the employees it could be measured for.
  const avgKeys = [...(ROLE_KEYS[who.role] ?? []), ...[...new Set(team.flatMap((u) => Object.keys(teamNow.get(u.id)!)).filter((k) => k.startsWith('sales:')))].sort(), ...TASK_KEYS];
  const average: Metrics = {};
  for (const k of avgKeys) {
    const vals = team.map((u) => metricValue(teamNow.get(u.id)!, k)).filter((v): v is number => v !== null);
    average[k] = vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100 : null;
  }

  return {
    month, previousMonth: months[1], keys, main: mainKeys(who.role), cur, prev,
    trend: months.map((ym, i) => ({ month: ym, m: byMonth[i] })),
    colleagues, rank: colleagues.find((u) => u.id === who.id)!.rank, average,
    now: { tasksOverdue, ...(owned ?? {}) } as { tasksOverdue: number; customers?: number; followUpsOverdue?: number },
  };
}
export type EmployeeReview = Awaited<ReturnType<typeof employeeReview>>;

/**
 * What the model is told: the role and numbers only. Never a name, phone, email, customer, task title or any typed text.
 * Keys are the metric names; null = nothing to measure.
 */
export function reviewFacts(role: string, r: EmployeeReview) {
  const pick = (m: Metrics, keys: string[]) => Object.fromEntries(keys.map((k) => [k, metricValue(m, k)]));
  return {
    role: role === 'support' ? 'sales' : role === 'ops' ? 'operations' : role === 'finance' ? 'accounting' : 'management',
    month: r.month, monthInProgress: r.month === currentMonth(),
    current: pick(r.cur, r.keys), previous: pick(r.prev, r.keys),
    trend: r.trend.map((t) => ({ month: t.month, ...pick(t.m, r.main) })),
    roleAverage: r.average, employeesInRole: r.colleagues.length, rankInRole: r.rank,
    now: r.now,
  };
}
