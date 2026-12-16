'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, schema } from '@/db';
import { canOpenCustomer } from '@/modules/crm/access';
import { ksaDay, ksaNoon } from '@/modules/crm/dates';
import { crmRepo } from '@/modules/crm/repo';
import { audit } from '@/modules/notify';
import { pushStaff, staffInbox, type StaffNote } from '@/modules/notify/staff-inbox';
import { requireStaff } from '@/modules/staff/session';
import type { ActionResult } from '@/ui/toast';
import { bulkIds, eachRow } from '@/modules/staff/bulk';
import { canEditProject, canEditTask, canSeeTask, canToggleTask, canWorkTask } from './access';
import { removeTaskFiles } from './attachments';
import { closeFollowUp, syncFollowUpTask } from './auto';
import { PROJECT_STATUSES, TASK_PRIORITIES, TASK_REPEATS, TASK_STATUSES, tasksDict, type TaskRepeat } from './i18n';
import { addDays, tasksRepo, taskToday } from './repo';
import { asLocale } from '@/lib/i18n';

// Nothing in this file sends an email or a WhatsApp message: staff are told about tasks through the in-app bell only
// (modules/notify/staff-inbox.ts). Every action checks who is asking before it reads or changes anything.

export type TaskState = { ok?: string; error?: string } | null;
type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>['transaction']>[0]>[0];
const { taskActivity, taskChecklistItems, taskComments, taskAttachments, taskLabels, taskProjects, taskProjectMembers, staffTasks, staffUsers } = schema;

const loc = (fd: FormData) => asLocale(fd.get('locale'));
const uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
/** A real calendar day (not 31 February). */
const realDay = (v: string) => { const noon = ksaNoon(v); return !Number.isNaN(noon.getTime()) && ksaDay(noon) === v; };
/** Every page of the staff console that shows tasks (lists, dashboard cards, the sidebar badge, the bell, customer files). */
function refresh(locale: string) {
  revalidatePath(`/${locale}/staff`, 'layout');
}
const log = (tx: Tx, rows: { taskId: string; actorId: string | null; kind: string; detail?: Record<string, unknown> }[]) =>
  rows.length ? tx.insert(taskActivity).values(rows.map((r) => ({ ...r, detail: r.detail ?? null }))) : Promise.resolve();

/** The task, if `me` may see it. */
async function visibleTask(me: Awaited<ReturnType<typeof requireStaff>>, id: unknown) {
  const p = uuid.safeParse(id);
  if (!p.success) return null;
  const t = await tasksRepo.get(p.data);
  if (!t) return null;
  const member = me.role !== 'admin' && t.projectId ? await tasksRepo.isMember(t.projectId, me.id) : false;
  return canSeeTask(me, t, member) ? t : null;
}

const taskSchema = z.object({
  title: z.string().trim().min(1).max(160),
  note: z.string().trim().max(4000).transform((v) => v || null),
  dueOn: day,
  startOn: day.or(z.literal('')).transform((v) => v || null),
  priority: z.enum(TASK_PRIORITIES),
  repeat: z.enum(TASK_REPEATS),
  projectId: uuid.or(z.literal('')).transform((v) => v || null),
  orderNo: z.string().trim().max(60),
  trackingNo: z.string().trim().max(80),
});

/**
 * Creates a task, or changes one (creator or management). A new task goes to the creator, or, for those allowed
 * to give tasks (`tasksRepo.assignable`), to the chosen employees: each gets their own copy, tied by one batch id.
 */
export async function taskSaveAction(_: TaskState, fd: FormData): Promise<TaskState> {
  const locale = loc(fd);
  const me = await requireStaff(locale);
  const d = tasksDict(locale);
  const p = taskSchema.safeParse({
    title: str(fd, 'title'), note: str(fd, 'note'), dueOn: str(fd, 'dueOn'), startOn: str(fd, 'startOn'), priority: str(fd, 'priority') || 'normal',
    repeat: str(fd, 'repeat') || 'none', projectId: str(fd, 'projectId'), orderNo: str(fd, 'orderNo'), trackingNo: str(fd, 'trackingNo'),
  });
  if (!p.success) return { error: p.error.issues.some((i) => i.path[0] === 'title') ? d.errors.title : d.errors.invalid };
  const v = p.data;
  if (!realDay(v.dueOn) || (v.startOn && !realDay(v.startOn))) return { error: d.errors.invalid };
  if (v.startOn && v.startOn > v.dueOn) return { error: d.errors.dates };

  const rawId = str(fd, 'id');
  const cur = rawId ? await visibleTask(me, rawId) : null;
  if (rawId && (!cur || !canEditTask(me, cur))) return { error: d.errors.denied };
  if (!cur && v.dueOn < taskToday()) return { error: d.errors.past };

  // the project: management any that is not archived; others one they are a member of. An unchanged project stays as is.
  if (v.projectId && v.projectId !== cur?.projectId) {
    const pr = await tasksRepo.project(v.projectId);
    if (!pr || pr.status === 'archived' || (me.role !== 'admin' && !(await tasksRepo.isMember(v.projectId, me.id)))) return { error: d.errors.project };
  }
  // who gets it: an unchanged assignee stays as is; anyone else must be in the list this employee may assign to
  const allowed = await tasksRepo.assignable(me, v.projectId);
  const ok = (id: string) => allowed.some((s) => s.id === id);
  let assignees: string[];
  if (cur) {
    const a = uuid.safeParse(fd.get('assigneeId'));
    if (!a.success || (a.data !== cur.assigneeId && !ok(a.data))) return { error: d.errors.assignee };
    assignees = [a.data];
  } else if (fd.get('allStaff') === 'on') {
    if (me.role !== 'admin') return { error: d.errors.denied };
    assignees = allowed.map((s) => s.id);
  } else {
    const picked = [...new Set(fd.getAll('assignees').map(String))].filter(Boolean);
    if (picked.some((id) => !uuid.safeParse(id).success || !ok(id))) return { error: d.errors.assignee };
    assignees = picked.length ? picked : [me.id];
  }
  if (!assignees.length || assignees.length > 300) return { error: d.errors.assignee };

  // links: the customer comes from the customer file only and stays; order and shipment are typed as their numbers
  let customerId = cur?.customerId ?? null;
  if (!cur && str(fd, 'customerId')) {
    const cid = uuid.safeParse(str(fd, 'customerId'));
    const c = cid.success ? await crmRepo.ownerOf(cid.data) : null;
    if (!c || !canOpenCustomer(me, c.ownerId)) return { error: d.errors.denied };
    customerId = cid.data!;
  }
  let orderId: string | null = null;
  if (v.orderNo) {
    orderId = v.orderNo === cur?.orderNo ? cur.orderId : await tasksRepo.orderByNo(v.orderNo);
    if (!orderId) return { error: d.errors.order };
  }
  let shipmentId: number | null = null;
  if (v.trackingNo) {
    shipmentId = v.trackingNo === cur?.trackingNo ? cur.shipmentId : await tasksRepo.shipmentByNo(v.trackingNo);
    if (!shipmentId) return { error: d.errors.shipment };
  }
  const labelIds = [...new Set(fd.getAll('labels').map(String))].filter((x) => uuid.safeParse(x).success).slice(0, 20);
  const known = labelIds.length ? new Set((await tasksRepo.labels()).map((l) => l.id)) : new Set<string>();
  const labels = labelIds.filter((x) => known.has(x));

  const set = { title: v.title, note: v.note, dueOn: v.dueOn, startOn: v.startOn, priority: v.priority, repeat: v.repeat, projectId: v.projectId, orderId, shipmentId };
  const db = await getDb();
  let firstId = cur?.id ?? '';
  try {
    await db.transaction(async (tx) => {
      if (cur) {
        const to = assignees[0];
        await tasksRepo.update(tx, cur.id, { ...set, assigneeId: to });
        await tasksRepo.setLabels(tx, [cur.id], labels);
        const acts: { taskId: string; actorId: string; kind: string; detail?: Record<string, unknown> }[] = [];
        const act = (kind: string, detail?: Record<string, unknown>) => acts.push({ taskId: cur.id, actorId: me.id, kind, detail });
        if (to !== cur.assigneeId) act('assignee', { from: cur.assignee, to: allowed.find((s) => s.id === to)?.name ?? '' });
        if (v.dueOn !== cur.dueOn) act('due', { from: cur.dueOn, to: v.dueOn });
        if (v.startOn !== cur.startOn) act('start', { from: cur.startOn, to: v.startOn });
        if (v.priority !== cur.priority) act('priority', { from: cur.priority, to: v.priority });
        if (v.title !== cur.title || v.note !== cur.note || v.repeat !== cur.repeat || v.projectId !== cur.projectId || orderId !== cur.orderId || shipmentId !== cur.shipmentId || labels.slice().sort().join() !== cur.labelIds.split(',').filter(Boolean).sort().join()) act('edited');
        await log(tx, acts);
        if (to !== cur.assigneeId && to !== me.id) await pushStaff(tx, [{ staffId: to, type: 'task.assigned', taskId: cur.id, payload: { by: me.name } }]);
        await audit(tx, { actorType: 'staff', actorId: me.id, action: 'task.update', entity: 'staff_task', entityId: cur.id, diff: { ...set, assigneeId: to, from: { assigneeId: cur.assigneeId, dueOn: cur.dueOn, priority: cur.priority } } });
      } else {
        const batchId = assignees.length > 1 ? randomUUID() : null;
        const made = await tasksRepo.insertMany(tx, assignees.map((assigneeId) => ({ ...set, assigneeId, kind: 'manual', createdBy: me.id, customerId, batchId })));
        firstId = made[0].id;
        if (labels.length) await tasksRepo.setLabels(tx, made.map((m) => m.id), labels);
        await log(tx, made.map((m) => ({ taskId: m.id, actorId: me.id, kind: 'created' })));
        await pushStaff(tx, made.filter((m) => m.assigneeId !== me.id).map((m): StaffNote => ({ staffId: m.assigneeId, type: 'task.assigned', taskId: m.id, payload: { by: me.name } })));
        await audit(tx, { actorType: 'staff', actorId: me.id, action: 'task.create', entity: 'staff_task', entityId: firstId, diff: { ...set, customerId, batchId, assignees } });
      }
    });
  } catch (e) {
    console.error('[tasks]', e);
    return { error: d.errors.generic };
  }
  refresh(locale);
  const base = `/${locale}/staff`;
  // a task started from a customer file goes back to it; a group task shows its copies; otherwise the task itself
  if (!cur && customerId) redirect(`${base}/customers/${customerId}`);
  if (!cur && assignees.length > 1) redirect(`${base}/tasks/${firstId}`);
  redirect(`${base}/tasks/${firstId}`);
}

/** The day a repeating task comes back: the next step after its due day that is not in the past. */
function nextDue(due: string, repeat: TaskRepeat, today: string) {
  const step = (d: string) => {
    if (repeat === 'daily') return addDays(d, 1);
    if (repeat === 'weekly') return addDays(d, 7);
    const [y, m, dd] = d.split('-').map(Number);
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); // last day of the next month
    return new Date(Date.UTC(y, m, Math.min(dd, last))).toISOString().slice(0, 10);
  };
  let n = step(due);
  for (let i = 0; n < today && i < 4000; i++) n = step(n);
  return n;
}

/** Opens the next occurrence of a repeating task that was just closed: same fields, labels and checklist (unticked), next dates. */
async function openNext(tx: Tx, t: NonNullable<Awaited<ReturnType<typeof tasksRepo.get>>>, by: { id: string; name: string }) {
  const dueOn = nextDue(t.dueOn, t.repeat as TaskRepeat, taskToday());
  const shift = Math.round((new Date(`${dueOn}T00:00:00Z`).getTime() - new Date(`${t.dueOn}T00:00:00Z`).getTime()) / 86_400_000);
  const [n] = await tasksRepo.insertMany(tx, [{
    title: t.title, note: t.note, assigneeId: t.assigneeId, createdBy: t.createdBy, customerId: t.customerId, orderId: t.orderId, shipmentId: t.shipmentId, projectId: t.projectId,
    kind: 'manual', priority: t.priority, repeat: t.repeat, dueOn, startOn: t.startOn ? addDays(t.startOn, shift) : null,
  }]);
  await tx.execute(sql`insert into task_label_links (task_id, label_id) select ${n.id}::uuid, label_id from task_label_links where task_id = ${t.id}::uuid`);
  await tx.execute(sql`insert into task_checklist_items (task_id, title, position) select ${n.id}::uuid, title, position from task_checklist_items where task_id = ${t.id}::uuid`);
  await tx.update(staffTasks).set({ nextTaskId: n.id }).where(eq(staffTasks.id, t.id));
  await log(tx, [{ taskId: t.id, actorId: null, kind: 'repeat', detail: { dueOn } }, { taskId: n.id, actorId: null, kind: 'repeatFrom' }]);
  if (t.assigneeId !== by.id) await pushStaff(tx, [{ staffId: t.assigneeId, type: 'task.assigned', taskId: n.id, payload: { by: by.name } }]);
  return n.id;
}

/**
 * Moves a task to another status (the board, the status menu, "done"): the assignee, the creator, or management.
 * Closing a follow-up task is the same as "followed up" on the customer file; it is not reopened by hand (a new
 * follow-up date on the customer file opens a new one). An ACD task is never moved by hand.
 * Closing a repeating task opens the next one, once.
 */
export async function taskStatusAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const me = await requireStaff(locale);
  const d = tasksDict(locale);
  const to = z.enum(TASK_STATUSES).safeParse(fd.get('to'));
  if (!to.success) return { error: d.errors.invalid };
  const t = await visibleTask(me, fd.get('id'));
  if (!t || !canToggleTask(me, t)) return { error: d.errors.denied };
  if (t.status === to.data) return; // already there
  const db = await getDb();
  const done = to.data === 'done';
  let opened = false;
  if (t.kind === 'follow_up' && (done || t.status === 'done')) {
    const customerId = t.customerId;
    if (!done || !customerId) return { error: d.errors.denied };
    const c = await crmRepo.current(customerId);
    await db.transaction(async (tx) => {
      // both close the task; a reminder that is still set is cleared the way the customer file does it
      if (c?.followUpAt) await closeFollowUp(tx, customerId, me.id);
      else await syncFollowUpTask(tx, customerId, me.id);
      await log(tx, [{ taskId: t.id, actorId: me.id, kind: 'status', detail: { from: t.status, to: 'done' } }]);
      await audit(tx, { actorType: 'staff', actorId: me.id, action: 'task.done', entity: 'staff_task', entityId: t.id, diff: { kind: t.kind, customerId } });
    });
  } else {
    await db.transaction(async (tx) => {
      await tasksRepo.update(tx, t.id, { status: to.data, doneAt: done ? new Date() : null, doneBy: done ? me.id : null });
      await log(tx, [{ taskId: t.id, actorId: me.id, kind: 'status', detail: { from: t.status, to: to.data } }]);
      if (done && t.kind === 'manual' && t.repeat !== 'none' && !t.nextTaskId) { await openNext(tx, t, me); opened = true; }
      await audit(tx, { actorType: 'staff', actorId: me.id, action: done ? 'task.done' : t.status === 'done' ? 'task.reopen' : 'task.status', entity: 'staff_task', entityId: t.id, diff: { from: t.status, to: to.data } });
    });
  }
  refresh(locale);
  return { ok: opened ? d.ok.nextOpened : d.ok.status };
}

/** Deletes a manual task with its checklist, comments and files: its creator or management. */
export async function taskDeleteAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const me = await requireStaff(locale);
  const d = tasksDict(locale);
  const t = await removeTask(me, fd.get('id'));
  if (!t) return { error: d.errors.denied };
  refresh(locale);
  redirect(t.projectId ? `/${locale}/staff/tasks/projects/${t.projectId}` : `/${locale}/staff/tasks`);
}

/** The delete itself (its creator or management): the task, then its files. Null when not allowed. */
async function removeTask(me: Awaited<ReturnType<typeof requireStaff>>, id: unknown) {
  const t = await visibleTask(me, id);
  if (!t || !canEditTask(me, t)) return null;
  const db = await getDb();
  const keys = (await db.select({ key: taskAttachments.key }).from(taskAttachments).where(eq(taskAttachments.taskId, t.id))).map((r) => r.key);
  await db.transaction(async (tx) => {
    await tasksRepo.remove(tx, t.id);
    await audit(tx, { actorType: 'staff', actorId: me.id, action: 'task.delete', entity: 'staff_task', entityId: t.id, diff: { title: t.title, assigneeId: t.assigneeId, dueOn: t.dueOn, customerId: t.customerId, projectId: t.projectId } });
  });
  await removeTaskFiles(keys);
  return t;
}

/**
 * The task lists' bulk bar and delete icon: `to` moves every ticked task through taskStatusAction (same checks, one task at a time);
 * `cmd=delete` deletes the ones you may delete. Tasks you may not touch are skipped and counted.
 */
export async function taskBulkAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const me = await requireStaff(locale);
  const d = tasksDict(locale);
  const ids = bulkIds(fd);
  const del = fd.get('cmd') === 'delete';
  const to = String(fd.get('to') ?? '');
  if (!ids || (!del && !(TASK_STATUSES as readonly string[]).includes(to))) return { error: d.errors.invalid };
  const res = await eachRow(locale, ids, async (id) => {
    if (del) return (await removeTask(me, id)) ? true : d.errors.denied;
    const one = new FormData();
    one.set('locale', locale); one.set('id', id); one.set('to', to);
    const r = await taskStatusAction(one);
    return r && r.error ? r.error : true;
  }, del ? undefined : d.ok.status);
  refresh(locale);
  return res;
}

// ---------------------------------------------------------------- checklist
export async function checklistAddAction(_: TaskState, fd: FormData): Promise<TaskState> {
  const locale = loc(fd);
  const me = await requireStaff(locale);
  const d = tasksDict(locale);
  const title = str(fd, 'title').slice(0, 200);
  if (!title) return { error: d.errors.invalid };
  const t = await visibleTask(me, fd.get('taskId'));
  if (!t || !canWorkTask(me, t)) return { error: d.errors.denied };
  const db = await getDb();
  await db.transaction(async (tx) => {
    const [{ n }] = await tx.select({ n: sql<number>`coalesce(max(${taskChecklistItems.position}), 0)::int + 1` }).from(taskChecklistItems).where(eq(taskChecklistItems.taskId, t.id));
    if (n > 100) return;
    await tx.insert(taskChecklistItems).values({ taskId: t.id, title, position: n });
    await log(tx, [{ taskId: t.id, actorId: me.id, kind: 'checkAdd', detail: { title } }]);
    await tasksRepo.touch(tx, t.id);
  });
  refresh(locale);
  return { ok: d.ok.saved };
}

/** Ticks, unticks (op = toggle) or removes (op = remove) one checklist item. */
export async function checklistItemAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const me = await requireStaff(locale);
  const d = tasksDict(locale);
  const id = uuid.safeParse(fd.get('id'));
  if (!id.success) return { error: d.errors.invalid };
  const db = await getDb();
  const [item] = await db.select().from(taskChecklistItems).where(eq(taskChecklistItems.id, id.data)).limit(1);
  const t = item ? await visibleTask(me, item.taskId) : null;
  if (!item || !t || !canWorkTask(me, t)) return { error: d.errors.denied };
  const remove = fd.get('op') === 'remove';
  await db.transaction(async (tx) => {
    if (remove) await tx.delete(taskChecklistItems).where(eq(taskChecklistItems.id, item.id));
    else await tx.update(taskChecklistItems).set({ done: !item.done }).where(eq(taskChecklistItems.id, item.id));
    await log(tx, [{ taskId: t.id, actorId: me.id, kind: remove ? 'checkRemove' : item.done ? 'checkUndone' : 'checkDone', detail: { title: item.title } }]);
    await tasksRepo.touch(tx, t.id);
  });
  refresh(locale);
  return { ok: d.ok.saved };
}

// ---------------------------------------------------------------- comments
/** A comment by anyone who may see the task. The assignee and the creator are told through the bell (not the author). */
export async function commentAddAction(_: TaskState, fd: FormData): Promise<TaskState> {
  const locale = loc(fd);
  const me = await requireStaff(locale);
  const d = tasksDict(locale);
  const body = str(fd, 'body').slice(0, 4000);
  if (!body) return { error: d.errors.comment };
  const t = await visibleTask(me, fd.get('taskId'));
  if (!t) return { error: d.errors.denied };
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.insert(taskComments).values({ taskId: t.id, authorId: me.id, body });
    await log(tx, [{ taskId: t.id, actorId: me.id, kind: 'comment' }]);
    await tasksRepo.touch(tx, t.id);
    const tell = [...new Set([t.assigneeId, t.createdBy])].filter((x): x is string => !!x && x !== me.id);
    await pushStaff(tx, tell.map((staffId): StaffNote => ({ staffId, type: 'task.comment', taskId: t.id, payload: { by: me.name } })));
    await audit(tx, { actorType: 'staff', actorId: me.id, action: 'task.comment', entity: 'staff_task', entityId: t.id });
  });
  refresh(locale);
  return { ok: d.ok.comment };
}

/** Deletes a comment: its author or management. */
export async function commentDeleteAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const me = await requireStaff(locale);
  const d = tasksDict(locale);
  const id = uuid.safeParse(fd.get('id'));
  if (!id.success) return { error: d.errors.invalid };
  const db = await getDb();
  const [c] = await db.select().from(taskComments).where(eq(taskComments.id, id.data)).limit(1);
  if (!c || (me.role !== 'admin' && c.authorId !== me.id) || !(await visibleTask(me, c.taskId))) return { error: d.errors.denied };
  await db.transaction(async (tx) => {
    await tx.delete(taskComments).where(eq(taskComments.id, c.id));
    await log(tx, [{ taskId: c.taskId, actorId: me.id, kind: 'commentDelete' }]);
    await audit(tx, { actorType: 'staff', actorId: me.id, action: 'task.comment_delete', entity: 'staff_task', entityId: c.taskId, diff: { authorId: c.authorId } });
  });
  refresh(locale);
  return { ok: d.ok.deleted };
}

// ---------------------------------------------------------------- attachments (upload: /api/staff/tasks/attachment)
/** Removes a file from a task: whoever uploaded it, or management. */
export async function attachmentDeleteAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const me = await requireStaff(locale);
  const d = tasksDict(locale);
  const id = uuid.safeParse(fd.get('id'));
  if (!id.success) return { error: d.errors.invalid };
  const db = await getDb();
  const [a] = await db.select().from(taskAttachments).where(eq(taskAttachments.id, id.data)).limit(1);
  if (!a || (me.role !== 'admin' && a.uploadedBy !== me.id) || !(await visibleTask(me, a.taskId))) return { error: d.errors.denied };
  await db.transaction(async (tx) => {
    await tx.delete(taskAttachments).where(eq(taskAttachments.id, a.id));
    await log(tx, [{ taskId: a.taskId, actorId: me.id, kind: 'attachRemove', detail: { name: a.name } }]);
    await tasksRepo.touch(tx, a.taskId);
    await audit(tx, { actorType: 'staff', actorId: me.id, action: 'task.attachment_delete', entity: 'staff_task', entityId: a.taskId, diff: { name: a.name } });
  });
  await removeTaskFiles([a.key]);
  refresh(locale);
  return { ok: d.ok.deleted };
}

// ---------------------------------------------------------------- labels (management)
export async function labelSaveAction(_: TaskState, fd: FormData): Promise<TaskState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['admin']);
  const d = tasksDict(locale);
  const name = str(fd, 'name').slice(0, 40);
  const color = str(fd, 'color').toLowerCase();
  if (!name) return { error: d.errors.name };
  if (!/^#[0-9a-f]{6}$/.test(color)) return { error: d.errors.color };
  const rawId = str(fd, 'id');
  if (rawId && !uuid.safeParse(rawId).success) return { error: d.errors.notFound };
  const db = await getDb();
  await db.transaction(async (tx) => {
    const id = rawId
      ? (await tx.update(taskLabels).set({ name, color }).where(eq(taskLabels.id, rawId)).returning({ id: taskLabels.id }))[0]?.id
      : (await tx.insert(taskLabels).values({ name, color }).returning({ id: taskLabels.id }))[0].id;
    if (id) await audit(tx, { actorType: 'staff', actorId: me.id, action: rawId ? 'task_label.update' : 'task_label.create', entity: 'task_label', entityId: id, diff: { name, color } });
  });
  refresh(locale);
  return { ok: d.ok.saved };
}

export async function labelDeleteAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['admin']);
  const d = tasksDict(locale);
  const id = uuid.safeParse(fd.get('id'));
  if (!id.success) return { error: d.errors.notFound };
  const db = await getDb();
  await db.transaction(async (tx) => {
    const [l] = await tx.delete(taskLabels).where(eq(taskLabels.id, id.data)).returning({ name: taskLabels.name });
    if (l) await audit(tx, { actorType: 'staff', actorId: me.id, action: 'task_label.delete', entity: 'task_label', entityId: id.data, diff: l });
  });
  refresh(locale);
  return { ok: d.ok.deleted };
}

// ---------------------------------------------------------------- projects (every employee creates; the owner or management changes)
const projectSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(4000).transform((v) => v || null),
  ownerId: uuid,
  startOn: day.or(z.literal('')).transform((v) => v || null),
  endOn: day.or(z.literal('')).transform((v) => v || null),
  status: z.enum(PROJECT_STATUSES),
});

/** Creates or changes a project and its members (the owner is always a member). Archiving is a status. */
export async function projectSaveAction(_: TaskState, fd: FormData): Promise<TaskState> {
  const locale = loc(fd);
  const me = await requireStaff(locale);
  const d = tasksDict(locale);
  const rawId = str(fd, 'id');
  if (rawId) {
    const cur = uuid.safeParse(rawId).success ? await tasksRepo.project(rawId) : null;
    if (!cur || !canEditProject(me, cur)) return { error: d.errors.notFound };
  }
  // only management chooses the owner; everyone else owns the projects they create
  const ownerId = me.role === 'admin' ? str(fd, 'ownerId') : me.id;
  const p = projectSchema.safeParse({ name: str(fd, 'name'), description: str(fd, 'description'), ownerId, startOn: str(fd, 'startOn'), endOn: str(fd, 'endOn'), status: str(fd, 'status') || 'active' });
  if (!p.success) return { error: p.error.issues.some((i) => i.path[0] === 'name') ? d.errors.name : d.errors.invalid };
  const v = p.data;
  if ((v.startOn && !realDay(v.startOn)) || (v.endOn && !realDay(v.endOn))) return { error: d.errors.invalid };
  if (v.startOn && v.endOn && v.startOn > v.endOn) return { error: d.errors.dates };
  const picked = [...new Set([v.ownerId, ...fd.getAll('members').map(String)])].filter((x) => uuid.safeParse(x).success);
  const db = await getDb();
  // members must be real console staff; someone already in the project stays even if their account was disabled since
  const staff = await db.select({ id: staffUsers.id, status: staffUsers.status, role: staffUsers.role }).from(staffUsers).where(inArray(staffUsers.id, picked));
  const before = rawId ? new Set((await tasksRepo.members(rawId)).map((m) => m.id)) : new Set<string>();
  const members = staff.filter((s) => s.role !== 'pricing' && (s.status === 'active' || before.has(s.id))).map((s) => s.id);
  if (!members.includes(v.ownerId)) return { error: d.errors.assignee };
  let id = rawId;
  try {
    await db.transaction(async (tx) => {
      if (rawId) {
        const [u] = await tx.update(taskProjects).set(v).where(eq(taskProjects.id, rawId)).returning({ id: taskProjects.id });
        if (!u) throw new Error('notFound');
      } else id = (await tx.insert(taskProjects).values({ ...v, createdBy: me.id }).returning({ id: taskProjects.id }))[0].id;
      await tx.delete(taskProjectMembers).where(eq(taskProjectMembers.projectId, id));
      await tx.insert(taskProjectMembers).values(members.map((staffId) => ({ projectId: id, staffId })));
      await audit(tx, { actorType: 'staff', actorId: me.id, action: rawId ? 'task_project.update' : 'task_project.create', entity: 'task_project', entityId: id, diff: { ...v, members } });
    });
  } catch (e) {
    if (e instanceof Error && e.message === 'notFound') return { error: d.errors.notFound };
    console.error('[tasks]', e);
    return { error: d.errors.generic };
  }
  refresh(locale);
  redirect(`/${locale}/staff/tasks/projects/${id}`);
}

/** A project from its name only, made inside the task form. The creator is its owner and first member. */
export async function projectQuickAction(fd: FormData): Promise<{ id?: string; name?: string; error?: string }> {
  const locale = loc(fd);
  const me = await requireStaff(locale);
  const d = tasksDict(locale);
  const name = projectSchema.shape.name.safeParse(str(fd, 'name'));
  if (!name.success) return { error: d.errors.name };
  try {
    const id = await (await getDb()).transaction(async (tx) => {
      const v = { name: name.data, ownerId: me.id, status: 'active' };
      const [p] = await tx.insert(taskProjects).values({ ...v, createdBy: me.id }).returning({ id: taskProjects.id });
      await tx.insert(taskProjectMembers).values({ projectId: p.id, staffId: me.id });
      await audit(tx, { actorType: 'staff', actorId: me.id, action: 'task_project.create', entity: 'task_project', entityId: p.id, diff: { ...v, members: [me.id] } });
      return p.id;
    });
    return { id, name: name.data };
  } catch (e) {
    console.error('[tasks]', e);
    return { error: d.errors.generic };
  }
}

// ---------------------------------------------------------------- the bell
export async function staffNotificationsReadAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const me = await requireStaff(locale);
  await staffInbox.markAllRead(me.id);
  refresh(locale);
}


/**
 * The project list's status select and bulk bar: only the status changes (the save form's own rule: the owner or management),
 * written and audited like projectSaveAction does.
 */
export async function projectStatusAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const me = await requireStaff(locale);
  const d = tasksDict(locale);
  const ids = bulkIds(fd);
  const status = z.enum(PROJECT_STATUSES).safeParse(fd.get('status'));
  if (!ids || !status.success) return { error: d.errors.invalid };
  const db = await getDb();
  const res = await eachRow(locale, ids, async (id) => {
    const cur = await tasksRepo.project(id);
    if (!cur || !canEditProject(me, cur)) return d.errors.notFound;
    if (cur.status === status.data) return true;
    await db.transaction(async (tx) => {
      await tx.update(taskProjects).set({ status: status.data }).where(eq(taskProjects.id, id));
      await audit(tx, { actorType: 'staff', actorId: me.id, action: 'task_project.update', entity: 'task_project', entityId: id, diff: { status: status.data, from: cur.status } });
    });
    return true;
  }, d.ok.saved);
  refresh(locale);
  return res;
}
