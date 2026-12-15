import 'server-only';
import { and, asc, count, eq, isNotNull, isNull, lt, ne, or, sql, type SQL } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { qWhere } from '@/lib/search-sql';
import { ksaDay } from '@/modules/crm/dates';
import { taskToday } from '@/modules/tasks/repo';

// Neglect detection for management: customers nobody is following, overdue follow-ups and tasks per employee,
// and the employees whose follow-up is weak. Read-only; used by the neglect page, the daily summary and the assistant.

const { customers, customerNotes, crmEvents, orders, quotes, staffUsers, staffTasks } = schema;

/** A customer with an owner counts as "without follow-up" after this many days with no contact and no coming follow-up date. */
export const IDLE_DAYS = 14;
/** A customer with no owner is reported once the account is older than this many days. */
export const UNASSIGNED_DAYS = 2;
/** An employee's follow-up is weak when less than this share (%) of their customers was contacted in the last IDLE_DAYS days... */
export const WEAK_CONTACTED_PCT = 50;
/** ...or when they have at least this many overdue follow-ups. */
export const WEAK_OVERDUE_FOLLOW_UPS = 5;

const ts = (d: Date) => sql`${d.toISOString()}::timestamptz`;
/** Saudi midnight that starts today: a follow-up before it is overdue, one at or after it is still coming. */
const startOfKsaToday = (now = new Date()) => new Date(`${ksaDay(now)}T00:00:00+03:00`);
const daysAgo = (n: number, now = new Date()) => new Date(now.getTime() - n * 86_400_000);

/**
 * Last contact with a customer: the newest of a CRM change by staff (stage, seriousness, follow-up or note),
 * a note, a quote, or an order that left draft. Assigning the customer to someone is not a contact.
 */
const lastContact = sql`greatest(
  (select max(${crmEvents.createdAt}) from ${crmEvents} where ${crmEvents.customerId} = ${customers.id} and ${crmEvents.kind} in ('stage', 'serious', 'follow_up')),
  (select max(${customerNotes.createdAt}) from ${customerNotes} where ${customerNotes.customerId} = ${customers.id}),
  (select max(coalesce(${orders.submittedAt}, ${orders.createdAt})) from ${orders} where ${orders.customerId} = ${customers.id} and ${orders.status} <> 'draft'),
  (select max(${quotes.createdAt}) from ${quotes} inner join ${orders} on ${orders.id} = ${quotes.orderId} where ${orders.customerId} = ${customers.id})
)`;
/** Never contacted: counted from the day the account was created. */
const touchedAt = sql`coalesce(${lastContact}, ${customers.createdAt})`;
const idleDays = (now: Date) => sql<number>`floor(extract(epoch from (${ts(now)} - ${touchedAt})) / 86400)::int`;
/** Customers worth following: active accounts not marked "not serious". */
const followable = () => and(eq(customers.status, 'active'), ne(customers.stage, 'not_serious'));
const noComingFollowUp = (now: Date) => or(isNull(customers.followUpAt), lt(customers.followUpAt, startOfKsaToday(now)));
const idle = (now: Date) => sql`${touchedAt} < ${ts(daysAgo(IDLE_DAYS, now))}`;
const overdueFollowUp = (now: Date) => and(followable(), isNotNull(customers.ownerId), lt(customers.followUpAt, startOfKsaToday(now)));
/** Open tasks past their day. The follow-up tasks the system keeps are left out here: they are the overdue follow-ups. */
const overdueTask = () => and(ne(staffTasks.status, 'done'), lt(staffTasks.dueOn, taskToday()), ne(staffTasks.kind, 'follow_up'));

const one = async (from: typeof customers | typeof staffTasks, where: SQL | undefined) => {
  const db = await getDb();
  const [r] = await db.select({ n: count() }).from(from).where(where);
  return r?.n ?? 0;
};

/** The owner's / assignee's name as a searchable value, without joining (so the same condition serves the rows and the count). */
const ownerName = sql`(select su.name from staff_users su where su.id = ${customers.ownerId})`;
/** Search of the customer lists: name, company, account code, phone, and the owner's name. */
const customerQ = (q?: string) => qWhere(q, [customers.fullName, customers.companyName, customers.accountCode, ownerName], { phone: [customers.phone] });

export type NeglectedCustomer = { id: string; fullName: string; companyName: string | null; ownerId: string | null; owner: string | null; followUpAt: Date | null; days: number };
const customerCols = (now: Date) => ({
  id: customers.id, fullName: customers.fullName, companyName: customers.companyName, ownerId: customers.ownerId, owner: staffUsers.name,
  followUpAt: customers.followUpAt, days: idleDays(now),
});

/** Customers that have an owner, no coming follow-up date, and no contact for IDLE_DAYS days. Longest silence first. */
export async function customersWithoutFollowUp(limit = 50, offset = 0, q?: string): Promise<{ rows: NeglectedCustomer[]; total: number }> {
  const db = await getDb();
  const now = new Date();
  const where = and(followable(), isNotNull(customers.ownerId), noComingFollowUp(now), idle(now), customerQ(q));
  const [rows, total] = await Promise.all([
    db.select(customerCols(now)).from(customers).leftJoin(staffUsers, eq(staffUsers.id, customers.ownerId)).where(where)
      .orderBy(asc(touchedAt), asc(customers.id)).limit(limit).offset(offset),
    one(customers, where),
  ]);
  return { rows, total };
}

/** Customers with no owner whose account is older than UNASSIGNED_DAYS days. Oldest first; `days` = days since the last contact. */
export async function unassignedCustomers(limit = 50, offset = 0, q?: string): Promise<{ rows: NeglectedCustomer[]; total: number }> {
  const db = await getDb();
  const now = new Date();
  const where = and(followable(), isNull(customers.ownerId), lt(customers.createdAt, daysAgo(UNASSIGNED_DAYS, now)), customerQ(q));
  const [rows, total] = await Promise.all([
    db.select(customerCols(now)).from(customers).leftJoin(staffUsers, eq(staffUsers.id, customers.ownerId)).where(where)
      .orderBy(asc(customers.createdAt), asc(customers.id)).limit(limit).offset(offset),
    one(customers, where),
  ]);
  return { rows, total };
}

/** Follow-ups dated before today, grouped by employee (name order), oldest first inside each. */
export async function overdueFollowUps(limit = 100, offset = 0, q?: string) {
  const db = await getDb();
  const now = new Date();
  const where = and(overdueFollowUp(now), customerQ(q));
  const [rows, total] = await Promise.all([
    db.select({ id: customers.id, fullName: customers.fullName, companyName: customers.companyName, ownerId: customers.ownerId, owner: staffUsers.name, followUpAt: customers.followUpAt })
      .from(customers).leftJoin(staffUsers, eq(staffUsers.id, customers.ownerId)).where(where)
      .orderBy(asc(staffUsers.name), asc(customers.followUpAt), asc(customers.id)).limit(limit).offset(offset),
    one(customers, where),
  ]);
  return { rows, total };
}

/** Overdue tasks (other than follow-ups), grouped by employee (name order), oldest first inside each. */
export async function overdueTasks(limit = 100, offset = 0, q?: string) {
  const db = await getDb();
  // the task's title, its employee and its customer
  const where = and(overdueTask(), qWhere(q, [
    staffTasks.title, sql`(select su.name from staff_users su where su.id = ${staffTasks.assigneeId})`,
    sql`(select c.full_name from customers c where c.id = ${staffTasks.customerId})`, sql`(select c.account_code from customers c where c.id = ${staffTasks.customerId})`,
  ]));
  const [rows, total] = await Promise.all([
    db.select({
      id: staffTasks.id, title: staffTasks.title, kind: staffTasks.kind, dueOn: staffTasks.dueOn, assigneeId: staffTasks.assigneeId, assignee: staffUsers.name,
      customerId: staffTasks.customerId, customer: customers.fullName,
    }).from(staffTasks).innerJoin(staffUsers, eq(staffUsers.id, staffTasks.assigneeId)).leftJoin(customers, eq(customers.id, staffTasks.customerId)).where(where)
      .orderBy(asc(staffUsers.name), asc(staffTasks.dueOn), asc(staffTasks.id)).limit(limit).offset(offset),
    one(staffTasks, where),
  ]);
  return { rows, total };
}

export type EmployeeFollowUp = {
  id: string; name: string; role: string;
  owned: number; contacted: number; /** % of owned customers contacted in the last IDLE_DAYS days; null when they own none. */ contactedPct: number | null;
  overdueFollowUps: number; overdueTasks: number; /** Days since the contact with their longest-untouched customer; null when they own none. */ oldestDays: number | null;
  weak: boolean;
};

/**
 * One row per sales employee (active `support` role), plus anyone else who owns customers or has overdue tasks.
 * Weak = owns customers and (contactedPct < WEAK_CONTACTED_PCT or overdueFollowUps >= WEAK_OVERDUE_FOLLOW_UPS). Weak rows first.
 */
export async function employeeFollowUp(): Promise<EmployeeFollowUp[]> {
  const db = await getDb();
  const now = new Date();
  const [staff, owned, tasks] = await Promise.all([
    db.select({ id: staffUsers.id, name: staffUsers.name, role: staffUsers.role, status: staffUsers.status }).from(staffUsers),
    db.select({
      ownerId: customers.ownerId, owned: count(),
      contacted: sql<number>`(count(*) filter (where ${touchedAt} >= ${ts(daysAgo(IDLE_DAYS, now))}))::int`,
      overdue: sql<number>`(count(*) filter (where ${customers.followUpAt} < ${ts(startOfKsaToday(now))}))::int`,
      oldestDays: sql<number>`max(${idleDays(now)})`,
    }).from(customers).where(and(followable(), isNotNull(customers.ownerId))).groupBy(customers.ownerId),
    db.select({ assigneeId: staffTasks.assigneeId, n: count() }).from(staffTasks).where(overdueTask()).groupBy(staffTasks.assigneeId),
  ]);
  const ownedBy = new Map(owned.map((r) => [r.ownerId, r]));
  const tasksBy = new Map(tasks.map((r) => [r.assigneeId, r.n]));
  return staff
    .filter((u) => (u.role === 'support' && u.status === 'active') || ownedBy.has(u.id) || tasksBy.has(u.id))
    .map((u): EmployeeFollowUp => {
      const o = ownedBy.get(u.id);
      const ownedN = o?.owned ?? 0;
      const contacted = Number(o?.contacted ?? 0);
      const contactedPct = ownedN ? Math.round((contacted / ownedN) * 100) : null;
      const overdue = Number(o?.overdue ?? 0);
      return {
        id: u.id, name: u.name, role: u.role, owned: ownedN, contacted, contactedPct, overdueFollowUps: overdue, overdueTasks: tasksBy.get(u.id) ?? 0,
        oldestDays: o ? Number(o.oldestDays) : null,
        weak: ownedN > 0 && (contactedPct! < WEAK_CONTACTED_PCT || overdue >= WEAK_OVERDUE_FOLLOW_UPS),
      };
    })
    .sort((a, b) => Number(b.weak) - Number(a.weak) || (a.contactedPct ?? 101) - (b.contactedPct ?? 101) || a.name.localeCompare(b.name));
}

/** Counts and the worst rows, for the daily summary and the assistant. */
export async function neglectSummary(top = 5) {
  const now = new Date();
  const [noFollowUp, unassigned, overdueFollowUpCount, overdueTaskCount, employees] = await Promise.all([
    customersWithoutFollowUp(top), unassignedCustomers(top), one(customers, overdueFollowUp(now)), one(staffTasks, overdueTask()), employeeFollowUp(),
  ]);
  const weak = employees.filter((e) => e.weak);
  return {
    thresholds: { idleDays: IDLE_DAYS, unassignedDays: UNASSIGNED_DAYS, weakContactedPct: WEAK_CONTACTED_PCT, weakOverdueFollowUps: WEAK_OVERDUE_FOLLOW_UPS },
    counts: { noFollowUp: noFollowUp.total, unassigned: unassigned.total, overdueFollowUps: overdueFollowUpCount, overdueTasks: overdueTaskCount, weakEmployees: weak.length },
    top: { noFollowUp: noFollowUp.rows, unassigned: unassigned.rows, weakEmployees: weak.slice(0, top) },
    employees,
  };
}
export type NeglectSummary = Awaited<ReturnType<typeof neglectSummary>>;
