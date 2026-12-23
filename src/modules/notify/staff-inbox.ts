import 'server-only';
import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { qWhere } from '@/lib/search-sql';
import { ksaDay } from '@/modules/crm/dates';

// The staff bell: notifications shown inside the staff console only. Nothing here sends an email, a WhatsApp
// message or anything else outside the system (the outbox is not used).
type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>['transaction']>[0]>[0];
type Db = Awaited<ReturnType<typeof getDb>> | Tx;

export type StaffNote = { staffId: string; type: 'task.assigned' | 'task.comment'; taskId: string; payload?: Record<string, unknown> };

/** Call with rows returned by INSERT or a change of assignee, inside the same transaction. */
export async function notifyAssigned(tx: Tx, tasks: { id: string; assigneeId: string }[]) {
  await pushStaff(tx, tasks.map(({ id, assigneeId }) => ({ staffId: assigneeId, type: 'task.assigned', taskId: id })));
}

/** Writes bell rows inside the transaction that made the change. */
export async function pushStaff(db: Db, rows: StaffNote[]) {
  if (rows.length) await db.insert(s.staffNotifications).values(rows.map((r) => ({ ...r, payload: r.payload ?? {} })));
}

const addDays = (day: string, n: number) => new Date(new Date(`${day}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);

/**
 * "Due tomorrow" and "became overdue" reminders for open tasks, as one statement. It is safe to run any number of
 * times: the key (task, event, due day) is unique, so the same reminder is never written twice; a task whose date is
 * moved is reminded again for the new day. Tasks overdue for more than a week are left out, so a first run does not
 * flood the bell with old ones. With `staffId` only that employee's tasks are looked at (the lazy run on page load).
 */
const remindSql = (staffId?: string) => {
  const today = ksaDay(new Date());
  return sql`
    insert into staff_notifications (staff_id, type, task_id, payload, dedupe_key)
    select t.assignee_id, x.type, t.id, '{}'::jsonb, t.id::text || ':' || x.type || ':' || t.due_on::text
    from staff_tasks t
    cross join lateral (select case when t.due_on = ${addDays(today, 1)}::date then 'task.due_tomorrow' when t.due_on < ${today}::date then 'task.overdue' end as type) x
    where t.status <> 'done' and t.due_on between ${addDays(today, -7)}::date and ${addDays(today, 1)}::date and x.type is not null
      ${staffId ? sql`and t.assignee_id = ${staffId}::uuid` : sql``}
      and not exists (select 1 from staff_notifications n where n.dedupe_key = t.id::text || ':' || x.type || ':' || t.due_on::text)
    on conflict (dedupe_key) do nothing`;
};

/** The daily step (cron): reminders for every employee. Returns how many were written. */
export async function remindDueTasks(): Promise<number> {
  const db = await getDb();
  const r = await db.execute(sql`with ins as (${remindSql()} returning 1) select count(*)::int as n from ins`);
  return Number((r.rows[0] as { n: number } | undefined)?.n ?? 0);
}

/**
 * Unread count for the bell in the console header. The same round trip writes this employee's missing reminders,
 * so the bell is right even where the daily cron does not run.
 */
export async function staffBell(staffId: string): Promise<number> {
  const db = await getDb();
  const r = await db.execute(sql`
    with ins as (${remindSql(staffId)} returning 1)
    select (select count(*)::int from staff_notifications where staff_id = ${staffId}::uuid and read_at is null) + (select count(*)::int from ins) as n`);
  return Number((r.rows[0] as { n: number } | undefined)?.n ?? 0);
}

const n = s.staffNotifications;
/** The employee's own rows, narrowed by the search box: task title, customer, who wrote it, the numbers it names; `types` = the kinds whose name matched. */
const found = (staffId: string, f?: { q?: string; types?: string[] }) => {
  const hit = qWhere(f?.q, [s.staffTasks.title, s.customers.fullName,
    sql`concat_ws(' ', ${sql.join(['by', 'customerName', 'orderNo', 'invoiceNo', 'ticketNo', 'claimNo', 'trackingNo', 'receiptNo', 'containerNo', 'entryNo', 'subject', 'productName'].map((k) => sql`${n.payload}->>${k}::text`), sql`, `)})`]);
  return and(eq(n.staffId, staffId), hit && f?.types?.length ? or(hit, inArray(n.type, f.types)) : hit);
};
export const staffInbox = {
  /** Newest first, with what is needed to show the task's title in the reader's language. */
  async list(staffId: string, limit: number, offset: number, f?: { q?: string; types?: string[] }) {
    const db = await getDb();
    return db.select({
      id: n.id, type: n.type, taskId: n.taskId, payload: n.payload, readAt: n.readAt, createdAt: n.createdAt,
      title: s.staffTasks.title, kind: s.staffTasks.kind, dueOn: s.staffTasks.dueOn, customer: s.customers.fullName,
    }).from(n).leftJoin(s.staffTasks, eq(s.staffTasks.id, n.taskId)).leftJoin(s.customers, eq(s.customers.id, s.staffTasks.customerId))
      .where(found(staffId, f)).orderBy(desc(n.id)).limit(limit).offset(offset);
  },
  /** How many of the employee's notifications match the search. */
  async count(staffId: string, f: { q?: string; types?: string[] }) {
    const db = await getDb();
    const [r] = await db.select({ c: sql<number>`count(*)::int` }).from(n).leftJoin(s.staffTasks, eq(s.staffTasks.id, n.taskId)).leftJoin(s.customers, eq(s.customers.id, s.staffTasks.customerId))
      .where(found(staffId, f));
    return Number(r?.c ?? 0);
  },
  async counts(staffId: string) {
    const db = await getDb();
    const [r] = await db.select({ all: sql<number>`count(*)::int`, unread: sql<number>`count(*) filter (where ${n.readAt} is null)::int` }).from(n).where(eq(n.staffId, staffId));
    return { all: Number(r?.all ?? 0), unread: Number(r?.unread ?? 0) };
  },
  /** The newest unread one that is not about a task's text: what the header announces when it arrives. */
  async latest(staffId: string) {
    const db = await getDb();
    const [r] = await db.select({ id: n.id, type: n.type, payload: n.payload }).from(n).where(and(eq(n.staffId, staffId), isNull(n.readAt))).orderBy(desc(n.id)).limit(1);
    return r ?? null;
  },
  async get(staffId: string, id: number) {
    const db = await getDb();
    const [r] = await db.select({ id: n.id, type: n.type, taskId: n.taskId, payload: n.payload }).from(n).where(and(eq(n.id, id), eq(n.staffId, staffId))).limit(1);
    return r ?? null;
  },
  async markRead(staffId: string, id: number) {
    const db = await getDb();
    await db.update(n).set({ readAt: new Date() }).where(and(eq(n.id, id), eq(n.staffId, staffId), isNull(n.readAt)));
  },
  async markAllRead(staffId: string) {
    const db = await getDb();
    await db.update(n).set({ readAt: new Date() }).where(and(eq(n.staffId, staffId), isNull(n.readAt)));
  },
};
