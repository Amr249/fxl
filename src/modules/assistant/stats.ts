import 'server-only';
import { and, asc, desc, eq, ilike, isNull, lt, ne, sql, type SQL } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { ksaDay } from '@/modules/crm/dates';
import { FILTER_STAGES } from '@/modules/containers/rules';

// Counting queries of the owner's analytics tools (management only; the tools check the role). Read-only, and every
// result is a handful of numbers: no customer rows leave the database here.

const { customers, orders, containers, staffTasks, staffUsers } = s;

/** Saudi calendar days (YYYY-MM-DD), both included. */
export type DayRange = { from?: string; to?: string };
const startOf = (day: string) => new Date(`${day}T00:00:00+03:00`);
const endOf = (day: string) => new Date(`${day}T23:59:59.999+03:00`);
const within = (col: SQL, r: DayRange): SQL[] => [
  ...(r.from ? [sql`${col} >= ${startOf(r.from).toISOString()}::timestamptz`] : []),
  ...(r.to ? [sql`${col} <= ${endOf(r.to).toISOString()}::timestamptz`] : []),
];
const esc = (q: string) => q.replace(/[%_\\]/g, (m) => '\\' + m);
const n = sql<number>`count(*)::int`;

/** Orders counted on the day they were submitted (else created). Drafts are left out unless asked for by status. */
export async function countOrders(f: DayRange & { status?: string; type?: string }) {
  const db = await getDb();
  const at = sql`coalesce(${orders.submittedAt}, ${orders.createdAt})`;
  const where = and(f.status ? eq(orders.status, f.status) : ne(orders.status, 'draft'), f.type ? eq(orders.type, f.type) : undefined, ...within(at, f));
  const [byStatus, byType] = await Promise.all([
    db.select({ status: orders.status, n }).from(orders).where(where).groupBy(orders.status).orderBy(desc(n)),
    db.select({ type: orders.type, n }).from(orders).where(where).groupBy(orders.type).orderBy(desc(n)),
  ]);
  return { total: byStatus.reduce((a, r) => a + r.n, 0), byStatus, byType };
}

/** Customers counted on the day their account was created. `owner` is part of the responsible employee's name. */
export async function countCustomers(f: DayRange & { seriousness?: 'serious' | 'not_serious' | 'unrated'; stage?: string; owner?: string; unassigned?: boolean; country?: string }) {
  const db = await getDb();
  const conds: (SQL | undefined)[] = [...within(sql`${customers.createdAt}`, f)];
  if (f.seriousness) conds.push(f.seriousness === 'unrated' ? isNull(customers.seriousness) : eq(customers.seriousness, f.seriousness));
  if (f.stage) conds.push(eq(customers.stage, f.stage));
  if (f.country) conds.push(eq(customers.country, f.country.toUpperCase()));
  if (f.unassigned) conds.push(isNull(customers.ownerId));
  else if (f.owner) conds.push(ilike(staffUsers.name, `%${esc(f.owner.trim())}%`));
  const where = and(...conds);
  const join = eq(staffUsers.id, customers.ownerId); // only the owner-name filter needs it; kept on all three so they count the same set
  const [byStage, bySeriousness, byOwner] = await Promise.all([
    db.select({ stage: customers.stage, n }).from(customers).leftJoin(staffUsers, join).where(where).groupBy(customers.stage).orderBy(desc(n)),
    db.select({ seriousness: sql<string>`coalesce(${customers.seriousness}, 'unrated')`, n }).from(customers).leftJoin(staffUsers, join).where(where).groupBy(customers.seriousness).orderBy(desc(n)),
    db.select({ owner: staffUsers.name, n }).from(customers).leftJoin(staffUsers, join).where(where).groupBy(customers.ownerId, staffUsers.name).orderBy(desc(n)).limit(25),
  ]);
  return { total: byStage.reduce((a, r) => a + r.n, 0), byStage, bySeriousness, byOwner: byOwner.map((r) => ({ owner: r.owner ?? null, n: r.n })) };
}

/** Containers per status and per list filter, and the late ones (same rule as the containers page: deadline passed, not departed). */
export async function containersSummary() {
  const db = await getDb();
  const today = ksaDay(new Date());
  const rows = await db.select({ status: containers.status, n, late: sql<number>`(count(*) filter (where ${containers.prepDeadlineOn} < ${today}))::int` })
    .from(containers).groupBy(containers.status);
  const sum = (stages: readonly string[], k: 'n' | 'late' = 'n') => rows.filter((r) => stages.includes(r.status)).reduce((a, r) => a + r[k], 0);
  return {
    today, total: rows.reduce((a, r) => a + r.n, 0),
    inChina: sum(FILTER_STAGES.china), atSea: sum(FILTER_STAGES.sea), arrived: sum(FILTER_STAGES.arrived), late: sum(FILTER_STAGES.china, 'late'),
    byStatus: rows.map((r) => ({ status: r.status, n: r.n })).sort((a, b) => b.n - a.n),
  };
}

/** Open tasks due before today, counted per assignee, the employee with most first. */
export async function overdueTasksByAssignee() {
  const db = await getDb();
  return db.select({ assignee: staffUsers.name, role: staffUsers.role, n, oldestDueOn: sql<string>`min(${staffTasks.dueOn})::text` })
    .from(staffTasks).innerJoin(staffUsers, eq(staffUsers.id, staffTasks.assigneeId))
    .where(and(ne(staffTasks.status, 'done'), lt(staffTasks.dueOn, ksaDay(new Date()))))
    .groupBy(staffUsers.id, staffUsers.name, staffUsers.role).orderBy(desc(n), asc(staffUsers.name)).limit(50);
}

/** The id of an order by its number (case-insensitive, exact). */
export async function orderIdByNo(orderNo: string) {
  const db = await getDb();
  const [o] = await db.select({ id: orders.id }).from(orders).where(ilike(orders.orderNo, esc(orderNo.trim()))).limit(1);
  return o?.id ?? null;
}
