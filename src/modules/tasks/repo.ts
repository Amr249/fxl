import 'server-only';
import { and, asc, count, desc, eq, gt, gte, ilike, inArray, lt, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb, schema } from '@/db';
import { qWhere } from '@/lib/search-sql';
import { isLead } from '@/modules/crm/access';
import { ksaDay } from '@/modules/crm/dates';
import type { TaskSort } from './i18n';

const { staffTasks, staffUsers, customers, orders, shipments, taskProjects, taskProjectMembers, taskLabels, taskLabelLinks, taskChecklistItems, taskComments, taskAttachments, taskActivity } = schema;
type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>['transaction']>[0]>[0];
type Me = { id: string; role: string; teamLead: boolean };
const assignee = alias(staffUsers, 'assignee');
const creator = alias(staffUsers, 'creator');
const owner = alias(staffUsers, 'owner');

/** Today as a day in Saudi Arabia: a task due before it is overdue, one due on it is not. */
export const taskToday = () => ksaDay(new Date());
export const addDays = (day: string, n: number) => new Date(new Date(`${day}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const isOpen = () => ne(staffTasks.status, 'done');
const cols = {
  id: staffTasks.id, title: staffTasks.title, note: staffTasks.note, kind: staffTasks.kind, dueOn: staffTasks.dueOn, startOn: staffTasks.startOn, status: staffTasks.status,
  priority: staffTasks.priority, repeat: staffTasks.repeat, assigneeId: staffTasks.assigneeId, createdBy: staffTasks.createdBy, customerId: staffTasks.customerId,
  projectId: staffTasks.projectId, project: taskProjects.name, assignee: assignee.name, assigneeRole: assignee.role, customer: customers.fullName, customerOwnerId: customers.ownerId,
  checkTotal: sql<number>`(select count(*)::int from task_checklist_items ci where ci.task_id = ${staffTasks.id})`,
  checkDone: sql<number>`(select count(*)::int from task_checklist_items ci where ci.task_id = ${staffTasks.id} and ci.done)`,
  labelIds: sql<string>`coalesce((select string_agg(ll.label_id::text, ',') from task_label_links ll where ll.task_id = ${staffTasks.id}), '')`,
};

const base = (db: Awaited<ReturnType<typeof getDb>>) =>
  db.select(cols).from(staffTasks).innerJoin(assignee, eq(assignee.id, staffTasks.assigneeId)).leftJoin(customers, eq(customers.id, staffTasks.customerId)).leftJoin(taskProjects, eq(taskProjects.id, staffTasks.projectId));

/** What an employee may see: own tasks (assigned or created), tasks of their projects; the sales manager also the sales team's; management everything. */
export function visibleTo(me: Me): SQL | undefined {
  if (me.role === 'admin') return undefined;
  return or(
    eq(staffTasks.assigneeId, me.id), eq(staffTasks.createdBy, me.id),
    sql`${staffTasks.projectId} in (select pm.project_id from task_project_members pm where pm.staff_id = ${me.id}::uuid)`,
    isLead(me) ? eq(assignee.role, 'support') : undefined,
  );
}

/** Filters shared by the board, the list and the calendar. Every value is checked by the page before it gets here. */
export type TaskQuery = {
  who?: string; createdBy?: string; projectId?: string; noProject?: boolean; status?: string; open?: boolean; late?: boolean;
  priority?: string; labelId?: string; from?: string; to?: string; q?: string; batchId?: string; after?: string;
};
function where(me: Me, f: TaskQuery): SQL | undefined {
  return and(
    visibleTo(me),
    f.who ? eq(staffTasks.assigneeId, f.who) : undefined,
    f.createdBy ? eq(staffTasks.createdBy, f.createdBy) : undefined,
    f.projectId ? eq(staffTasks.projectId, f.projectId) : undefined,
    f.noProject ? sql`${staffTasks.projectId} is null` : undefined,
    f.status ? eq(staffTasks.status, f.status) : undefined,
    f.open || f.late ? isOpen() : undefined,
    f.late ? lt(staffTasks.dueOn, taskToday()) : undefined,
    f.priority ? eq(staffTasks.priority, f.priority) : undefined,
    f.labelId ? sql`exists (select 1 from task_label_links ll where ll.task_id = ${staffTasks.id} and ll.label_id = ${f.labelId}::uuid)` : undefined,
    f.from ? gte(staffTasks.dueOn, f.from) : undefined,
    f.to ? lte(staffTasks.dueOn, f.to) : undefined,
    f.batchId ? eq(staffTasks.batchId, f.batchId) : undefined,
    f.after ? gt(staffTasks.dueOn, f.after) : undefined,
    // the search box: task title, note, customer name / account code / company (mobile digits too)
    qWhere(f.q, [staffTasks.title, staffTasks.note, customers.fullName, customers.accountCode, customers.companyName], { phone: [customers.phone] }),
  );
}
const PRIORITY_RANK = sql`case ${staffTasks.priority} when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end`;
const STATUS_RANK = sql`case ${staffTasks.status} when 'in_progress' then 0 when 'todo' then 1 when 'waiting' then 2 else 3 end`;
const order = (sort: TaskSort | 'done'): SQL[] =>
  sort === 'done' ? [sql`${staffTasks.doneAt} desc nulls last`]
    : sort === 'priority' ? [PRIORITY_RANK, asc(staffTasks.dueOn)]
    : sort === 'created' ? [desc(staffTasks.createdAt)]
    : sort === 'updated' ? [desc(staffTasks.updatedAt)]
    : sort === 'status' ? [STATUS_RANK, asc(staffTasks.dueOn)]
    : [asc(staffTasks.dueOn), PRIORITY_RANK];

export const tasksRepo = {
  /** One page of the list view. */
  async list(me: Me, f: TaskQuery, o: { sort: TaskSort | 'done'; page: number; size: number }) {
    const db = await getDb();
    const w = where(me, f);
    const [rows, [{ n }]] = await Promise.all([
      base(db).where(w).orderBy(...order(o.sort), asc(staffTasks.id)).limit(o.size).offset((o.page - 1) * o.size),
      db.select({ n: count() }).from(staffTasks).innerJoin(assignee, eq(assignee.id, staffTasks.assigneeId)).leftJoin(customers, eq(customers.id, staffTasks.customerId)).where(w),
    ]);
    return { rows, total: n };
  },
  /** "My tasks": how many are due today, overdue, upcoming and done, for the section tabs. */
  async mineCounts(me: Me, scope: 'mine' | 'created') {
    const db = await getDb();
    const today = taskToday();
    const [r] = await db.select({
      today: sql<number>`count(*) filter (where ${staffTasks.status} <> 'done' and ${staffTasks.dueOn} = ${today}::date)::int`,
      overdue: sql<number>`count(*) filter (where ${staffTasks.status} <> 'done' and ${staffTasks.dueOn} < ${today}::date)::int`,
      upcoming: sql<number>`count(*) filter (where ${staffTasks.status} <> 'done' and ${staffTasks.dueOn} > ${today}::date)::int`,
      done: sql<number>`count(*) filter (where ${staffTasks.status} = 'done')::int`,
    }).from(staffTasks).where(scope === 'created' ? eq(staffTasks.createdBy, me.id) : eq(staffTasks.assigneeId, me.id));
    return r;
  },
  /** The board: open tasks by due day and the latest done ones, with the real number in every column. */
  async board(me: Me, f: TaskQuery, perColumn = 40) {
    const db = await getDb();
    const w = where(me, f);
    const [open, done, totals] = await Promise.all([
      base(db).where(and(w, isOpen())).orderBy(asc(staffTasks.dueOn), PRIORITY_RANK, asc(staffTasks.id)).limit(perColumn * 3),
      base(db).where(and(w, eq(staffTasks.status, 'done'))).orderBy(desc(staffTasks.doneAt), asc(staffTasks.id)).limit(perColumn),
      db.select({ status: staffTasks.status, n: count() }).from(staffTasks).innerJoin(assignee, eq(assignee.id, staffTasks.assigneeId)).leftJoin(customers, eq(customers.id, staffTasks.customerId)).where(w).groupBy(staffTasks.status),
    ]);
    return { rows: [...open, ...done], totals: Object.fromEntries(totals.map((t) => [t.status, t.n])) as Record<string, number> };
  },
  /** Tasks due inside a range of days, for the month grid. */
  async calendar(me: Me, f: TaskQuery, limit = 400) {
    const db = await getDb();
    return db.select({ id: staffTasks.id, title: staffTasks.title, kind: staffTasks.kind, dueOn: staffTasks.dueOn, status: staffTasks.status, priority: staffTasks.priority, customer: customers.fullName, assignee: assignee.name })
      .from(staffTasks).innerJoin(assignee, eq(assignee.id, staffTasks.assigneeId)).leftJoin(customers, eq(customers.id, staffTasks.customerId))
      .where(where(me, f)).orderBy(asc(staffTasks.dueOn), STATUS_RANK, PRIORITY_RANK, asc(staffTasks.id)).limit(limit);
  },
  /** Open tasks due today or earlier, oldest first: one employee's (the dashboard card and the badge count the same set). */
  async dueFor(staffId: string, limit: number) {
    const db = await getDb();
    return base(db).where(and(eq(staffTasks.assigneeId, staffId), isOpen(), lte(staffTasks.dueOn, taskToday()))).orderBy(asc(staffTasks.dueOn), asc(staffTasks.id)).limit(limit);
  },
  /** Overdue tasks of all staff, oldest first (management's dashboard). */
  async overdueAll(limit: number) {
    const db = await getDb();
    return base(db).where(and(isOpen(), lt(staffTasks.dueOn, taskToday()))).orderBy(asc(staffTasks.dueOn), asc(staffTasks.id)).limit(limit);
  },
  /** A customer's open tasks, for the customer file. */
  async forCustomer(customerId: string, limit = 10) {
    const db = await getDb();
    return base(db).where(and(eq(staffTasks.customerId, customerId), isOpen())).orderBy(asc(staffTasks.dueOn), asc(staffTasks.id)).limit(limit);
  },
  /** One task with everything its page shows. Who may see it is checked by the caller (`canSeeTask` + `isMember`). */
  async get(id: string) {
    const db = await getDb();
    const [t] = await db.select({
      ...cols, orderId: staffTasks.orderId, shipmentId: staffTasks.shipmentId, batchId: staffTasks.batchId, nextTaskId: staffTasks.nextTaskId,
      doneAt: staffTasks.doneAt, createdAt: staffTasks.createdAt, updatedAt: staffTasks.updatedAt,
      creator: creator.name, orderNo: orders.orderNo, trackingNo: shipments.trackingNo, projectOwnerId: taskProjects.ownerId, projectStatus: taskProjects.status,
    }).from(staffTasks).innerJoin(assignee, eq(assignee.id, staffTasks.assigneeId)).leftJoin(customers, eq(customers.id, staffTasks.customerId))
      .leftJoin(taskProjects, eq(taskProjects.id, staffTasks.projectId)).leftJoin(creator, eq(creator.id, staffTasks.createdBy))
      .leftJoin(orders, eq(orders.id, staffTasks.orderId)).leftJoin(shipments, eq(shipments.id, staffTasks.shipmentId))
      .where(eq(staffTasks.id, id)).limit(1);
    return t ?? null;
  },
  /** The checklist, comments, files and history of one task: four small reads at once. */
  async detail(taskId: string, activityPage = 1) {
    const db = await getDb();
    const author = alias(staffUsers, 'author');
    const actor = alias(staffUsers, 'actor');
    const [checklist, comments, attachments, activity, [{ n: activityTotal }]] = await Promise.all([
      db.select().from(taskChecklistItems).where(eq(taskChecklistItems.taskId, taskId)).orderBy(asc(taskChecklistItems.position), asc(taskChecklistItems.createdAt)),
      db.select({ id: taskComments.id, body: taskComments.body, authorId: taskComments.authorId, author: author.name, createdAt: taskComments.createdAt })
        .from(taskComments).innerJoin(author, eq(author.id, taskComments.authorId)).where(eq(taskComments.taskId, taskId)).orderBy(asc(taskComments.createdAt)).limit(200),
      db.select({ id: taskAttachments.id, name: taskAttachments.name, mime: taskAttachments.mime, size: taskAttachments.size, uploadedBy: taskAttachments.uploadedBy, createdAt: taskAttachments.createdAt })
        .from(taskAttachments).where(eq(taskAttachments.taskId, taskId)).orderBy(asc(taskAttachments.createdAt)),
      db.select({ id: taskActivity.id, kind: taskActivity.kind, detail: taskActivity.detail, actor: actor.name, createdAt: taskActivity.createdAt })
        .from(taskActivity).leftJoin(actor, eq(actor.id, taskActivity.actorId)).where(eq(taskActivity.taskId, taskId)).orderBy(desc(taskActivity.id)).limit(20).offset((activityPage - 1) * 20),
      db.select({ n: count() }).from(taskActivity).where(eq(taskActivity.taskId, taskId)),
    ]);
    return { checklist, comments, attachments, activity, activityTotal };
  },
  /** The copies of a task given to several employees. */
  async batch(batchId: string) {
    const db = await getDb();
    return db.select({ id: staffTasks.id, assignee: assignee.name, status: staffTasks.status }).from(staffTasks).innerJoin(assignee, eq(assignee.id, staffTasks.assigneeId))
      .where(eq(staffTasks.batchId, batchId)).orderBy(asc(assignee.name)).limit(200);
  },
  /** The customer a new task is started for: the name, and the owner to check who may open the file. */
  async customer(id: string) {
    const db = await getDb();
    const [c] = await db.select({ id: customers.id, name: customers.fullName, ownerId: customers.ownerId }).from(customers).where(eq(customers.id, id)).limit(1);
    return c ?? null;
  },
  async orderByNo(no: string) {
    const db = await getDb();
    const [o] = await db.select({ id: orders.id }).from(orders).where(eq(orders.orderNo, no)).limit(1);
    return o?.id ?? null;
  },
  async shipmentByNo(no: string) {
    const db = await getDb();
    const [o] = await db.select({ id: shipments.id }).from(shipments).where(eq(shipments.trackingNo, no)).limit(1);
    return o?.id ?? null;
  },
  /** Active staff of the console (the price updater has no console): everyone, or the sales team only. */
  async assignees(everyone: boolean) {
    const db = await getDb();
    return db.select({ id: staffUsers.id, name: staffUsers.name, role: staffUsers.role }).from(staffUsers)
      .where(and(eq(staffUsers.status, 'active'), everyone ? ne(staffUsers.role, 'pricing') : eq(staffUsers.role, 'support'))).orderBy(asc(staffUsers.name));
  },
  /**
   * Who `me` may give a task to: management anyone; the sales manager the sales team; the owner of the task's project
   * its members; everyone themself. The one rule for the form's list and for the action's check.
   */
  async assignable(me: Me & { name: string }, projectId?: string | null) {
    const self = { id: me.id, name: me.name, role: me.role };
    if (me.role === 'admin') return this.assignees(true);
    const list = isLead(me) ? await this.assignees(false) : [];
    if (projectId) {
      const p = await this.project(projectId);
      if (p?.ownerId === me.id) list.push(...(await this.members(projectId)).filter((m) => m.status === 'active').map((m) => ({ id: m.id, name: m.name, role: m.role })));
    }
    const seen = new Set<string>();
    return [self, ...list].filter((s) => !seen.has(s.id) && seen.add(s.id));
  },
  async insertMany(tx: Tx, rows: (typeof staffTasks.$inferInsert)[]) {
    return tx.insert(staffTasks).values(rows).returning({ id: staffTasks.id, assigneeId: staffTasks.assigneeId });
  },
  async update(tx: Tx, id: string, v: Partial<typeof staffTasks.$inferInsert>) {
    await tx.update(staffTasks).set({ ...v, updatedAt: new Date() }).where(eq(staffTasks.id, id));
  },
  async touch(tx: Tx, id: string) {
    await tx.update(staffTasks).set({ updatedAt: new Date() }).where(eq(staffTasks.id, id));
  },
  async remove(tx: Tx, id: string) {
    await tx.delete(staffTasks).where(eq(staffTasks.id, id));
  },

  // ---------------------------------------------------------------- labels
  async labels() {
    const db = await getDb();
    return db.select({ id: taskLabels.id, name: taskLabels.name, color: taskLabels.color }).from(taskLabels).orderBy(asc(taskLabels.name)).limit(200);
  },
  async labelsWithUse(page: number, size: number, q?: string) {
    const db = await getDb();
    const w = qWhere(q, [taskLabels.name]);
    const [rows, [{ n }]] = await Promise.all([
      db.select({ id: taskLabels.id, name: taskLabels.name, color: taskLabels.color, used: sql<number>`(select count(*)::int from task_label_links ll where ll.label_id = ${taskLabels.id})` })
        .from(taskLabels).where(w).orderBy(asc(taskLabels.name), asc(taskLabels.id)).limit(size).offset((page - 1) * size),
      db.select({ n: count() }).from(taskLabels).where(w),
    ]);
    return { rows, total: n };
  },
  async setLabels(tx: Tx, taskIds: string[], labelIds: string[]) {
    await tx.delete(taskLabelLinks).where(inArray(taskLabelLinks.taskId, taskIds));
    if (labelIds.length) await tx.insert(taskLabelLinks).values(taskIds.flatMap((taskId) => labelIds.map((labelId) => ({ taskId, labelId }))));
  },

  // ---------------------------------------------------------------- projects
  /** Projects `me` may see (management: all), with the number of tasks and of done tasks. */
  async projects(me: Me, o: { archived?: boolean; q?: string; page: number; size: number }) {
    const db = await getDb();
    const w = and(
      o.archived ? undefined : ne(taskProjects.status, 'archived'),
      me.role === 'admin' ? undefined : sql`${taskProjects.id} in (select pm.project_id from task_project_members pm where pm.staff_id = ${me.id}::uuid)`,
      qWhere(o.q, [taskProjects.name, taskProjects.description, owner.name]),
    );
    const [rows, [{ n }]] = await Promise.all([
      db.select({
        id: taskProjects.id, name: taskProjects.name, description: taskProjects.description, status: taskProjects.status, startOn: taskProjects.startOn, endOn: taskProjects.endOn,
        ownerId: taskProjects.ownerId, owner: owner.name,
        total: sql<number>`(select count(*)::int from staff_tasks t where t.project_id = ${taskProjects.id})`,
        done: sql<number>`(select count(*)::int from staff_tasks t where t.project_id = ${taskProjects.id} and t.status = 'done')`,
        members: sql<number>`(select count(*)::int from task_project_members pm where pm.project_id = ${taskProjects.id})`,
      }).from(taskProjects).innerJoin(owner, eq(owner.id, taskProjects.ownerId)).where(w).orderBy(asc(taskProjects.name), asc(taskProjects.id)).limit(o.size).offset((o.page - 1) * o.size),
      db.select({ n: count() }).from(taskProjects).innerJoin(owner, eq(owner.id, taskProjects.ownerId)).where(w),
    ]);
    return { rows, total: n };
  },
  /** Names of the projects a task may be put in by `me`: not archived, and theirs (management: any). */
  async projectOptions(me: Me) {
    const db = await getDb();
    return db.select({ id: taskProjects.id, name: taskProjects.name }).from(taskProjects)
      .where(and(ne(taskProjects.status, 'archived'), me.role === 'admin' ? undefined : sql`${taskProjects.id} in (select pm.project_id from task_project_members pm where pm.staff_id = ${me.id}::uuid)`))
      .orderBy(asc(taskProjects.name)).limit(200);
  },
  /** Every project `me` may see, archived ones too, for the filter menus. */
  async projectOptionsAll(me: Me) {
    const db = await getDb();
    return db.select({ id: taskProjects.id, name: taskProjects.name }).from(taskProjects)
      .where(me.role === 'admin' ? undefined : sql`${taskProjects.id} in (select pm.project_id from task_project_members pm where pm.staff_id = ${me.id}::uuid)`)
      .orderBy(asc(taskProjects.name)).limit(200);
  },
  async project(id: string) {
    const db = await getDb();
    const [p] = await db.select({
      id: taskProjects.id, name: taskProjects.name, description: taskProjects.description, status: taskProjects.status, startOn: taskProjects.startOn, endOn: taskProjects.endOn,
      ownerId: taskProjects.ownerId, owner: owner.name,
    }).from(taskProjects).innerJoin(owner, eq(owner.id, taskProjects.ownerId)).where(eq(taskProjects.id, id)).limit(1);
    return p ?? null;
  },
  async members(projectId: string) {
    const db = await getDb();
    return db.select({ id: staffUsers.id, name: staffUsers.name, role: staffUsers.role, status: staffUsers.status }).from(taskProjectMembers)
      .innerJoin(staffUsers, eq(staffUsers.id, taskProjectMembers.staffId)).where(eq(taskProjectMembers.projectId, projectId)).orderBy(asc(staffUsers.name));
  },
  async isMember(projectId: string | null, staffId: string) {
    if (!projectId) return false;
    const db = await getDb();
    const [r] = await db.select({ x: taskProjectMembers.staffId }).from(taskProjectMembers).where(and(eq(taskProjectMembers.projectId, projectId), eq(taskProjectMembers.staffId, staffId))).limit(1);
    return !!r;
  },
  /** Counts per status and late, for a project page. */
  async projectCounts(projectId: string) {
    const db = await getDb();
    const [r] = await db.select({
      total: sql<number>`count(*)::int`,
      todo: sql<number>`count(*) filter (where ${staffTasks.status} = 'todo')::int`,
      inProgress: sql<number>`count(*) filter (where ${staffTasks.status} = 'in_progress')::int`,
      waiting: sql<number>`count(*) filter (where ${staffTasks.status} = 'waiting')::int`,
      done: sql<number>`count(*) filter (where ${staffTasks.status} = 'done')::int`,
      late: sql<number>`count(*) filter (where ${staffTasks.status} <> 'done' and ${staffTasks.dueOn} < ${taskToday()}::date)::int`,
    }).from(staffTasks).where(eq(staffTasks.projectId, projectId));
    return r;
  },

  // ---------------------------------------------------------------- team
  /** Workload of every active employee: open, in progress, overdue, and done since the start of this week (Sunday, Saudi time). */
  async workload(page: number, size: number, q?: string) {
    const db = await getDb();
    const today = taskToday();
    const weekStart = addDays(today, -new Date(`${today}T00:00:00Z`).getUTCDay());
    const since = `${weekStart}T00:00:00+03:00`;
    const hit = qWhere(q, [sql`u.name`, sql`u.username`, sql`u.email`]);
    const found = hit ? sql`and (${hit})` : sql``;
    const r = await db.execute(sql`
      select u.id, u.name, u.role,
        count(t.id) filter (where t.status <> 'done')::int as "open",
        count(t.id) filter (where t.status = 'in_progress')::int as "inProgress",
        count(t.id) filter (where t.status <> 'done' and t.due_on < ${today}::date)::int as "overdue",
        count(t.id) filter (where t.status = 'done' and t.done_at >= ${since}::timestamptz)::int as "doneWeek"
      from staff_users u
      left join staff_tasks t on t.assignee_id = u.id and (t.status <> 'done' or t.done_at >= ${since}::timestamptz)
      where u.status = 'active' and u.role <> 'pricing' ${found}
      group by u.id, u.name, u.role order by u.name, u.id limit ${size} offset ${(page - 1) * size}`);
    const t = await db.execute(sql`select count(*)::int as n from staff_users u where u.status = 'active' and u.role <> 'pricing' ${found}`);
    return { weekStart, total: Number((t.rows[0] as { n: number }).n), rows: r.rows as { id: string; name: string; role: string; open: number; inProgress: number; overdue: number; doneWeek: number }[] };
  },
};
