import Link from '@/ui/link';
import type { ReactNode } from 'react';
import { fmtDate } from '@/lib/format';
import { ksaDay, ksaNoon } from '@/modules/crm/dates';
import { Badge, cx, TabLinks, Table, type BadgeTone } from '@/ui';
import { canEditTask, canToggleTask, isTasksAdmin } from './access';
import { taskBulkAction } from './actions';
import { bulkText } from '@/modules/staff/bulk-i18n';
import { Bulk, RowActions, RowCheck, SelectAll } from '@/ui/table-kit';
import { StatusMenu } from './components';
import { put, TASK_STATUSES, taskTitle, type TasksDict, type TaskView } from './i18n';

type Me = { id: string; role: string; teamLead: boolean };
export type LabelInfo = { id: string; name: string; color: string };

export const STATUS_TONE: Record<string, BadgeTone> = { todo: 'muted', in_progress: 'primary', waiting: 'warning', done: 'success' };
export const PRIORITY_TONE: Record<string, BadgeTone> = { low: 'muted', normal: 'muted', high: 'warning', urgent: 'accent' };
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const PAGE_SIZE = 20;
export const pageOf = (v: string | undefined) => Math.min(100_000, Math.max(1, Number.parseInt(v ?? '1', 10) || 1));
/** Builds "?a=1&b=2" from the values that are set. */
export const qs = (o: Record<string, string | number | undefined | null | false>) => {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== false && v !== '') u.set(k, String(v));
  const s = u.toString();
  return s ? `?${s}` : '';
};

/** Due date of a task; an open task past its day gets the "overdue" badge, one due today the "today" badge. */
export function TaskDue({ d, locale, task }: { d: TasksDict; locale: string; task: { dueOn: string; status: string } }) {
  const today = ksaDay(new Date());
  const open = task.status !== 'done';
  return (
    <span className="inline-flex flex-wrap items-center gap-2 whitespace-nowrap">
      {fmtDate(ksaNoon(task.dueOn), locale)}
      {open && task.dueOn < today && <Badge tone="accent">{d.overdue}</Badge>}
      {open && task.dueOn === today && <Badge tone="warning">{d.today}</Badge>}
    </span>
  );
}

/** The module's views as tabs. Team, reports and labels are management's. */
export function TasksNav({ d, locale, me, active }: { d: TasksDict; locale: string; me: Me; active: TaskView }) {
  const base = `/${locale}/staff/tasks`;
  const views: TaskView[] = ['my', 'board', 'list', 'calendar', 'projects', ...(isTasksAdmin(me) ? (['team', 'reports', 'labels'] as const) : [])];
  return (
    <div className="mb-5" role="navigation" aria-label={d.viewsNav}>
      <TabLinks tabs={views.map((v) => ({ href: v === 'my' ? base : `${base}/${v}`, label: d.views[v], active: v === active }))} />
    </div>
  );
}

export const TaskStatusBadge = ({ d, status }: { d: TasksDict; status: string }) => <Badge tone={STATUS_TONE[status] ?? 'muted'}>{d.statuses[status] ?? status}</Badge>;
export const PriorityBadge = ({ d, priority }: { d: TasksDict; priority: string }) => <Badge tone={PRIORITY_TONE[priority] ?? 'muted'}>{d.priorities[priority] ?? priority}</Badge>;

/** Label chips: a dot in the label's colour and its name. `ids` is the comma-separated list a task row carries. */
export function LabelChips({ ids, labels }: { ids: string; labels: LabelInfo[] }) {
  const mine = ids ? ids.split(',').map((id) => labels.find((l) => l.id === id)).filter((l): l is LabelInfo => !!l) : [];
  if (!mine.length) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {mine.map((l) => <span key={l.id} className="inline-flex items-center gap-1.5 rounded-xs bg-bg px-2 py-0.5 text-xs text-ink"><span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: l.color }} />{l.name}</span>)}
    </span>
  );
}

export function ProgressBar({ done, total, label }: { done: number; total: number; label: string }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <span className="flex min-w-32 items-center gap-2">
      <span role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-2 min-w-16 flex-1 overflow-hidden rounded-full bg-bg">
        <span className="block h-full bg-primary" style={{ width: `${pct}%` }} />
      </span>
      <span className="text-xs tabular-nums text-muted" dir="ltr">{pct}%</span>
    </span>
  );
}

type Row = {
  id: string; title: string; kind: string; customer: string | null; status: string; priority: string; dueOn: string; assignee: string; assigneeId: string; createdBy: string | null;
  project: string | null; checkTotal: number; checkDone: number; labelIds: string; repeat: string;
};

/** The status of a row: a menu for those who may change it, else a badge. A done follow-up is not reopened by hand. */
export function RowStatus({ d, locale, me, r }: { d: TasksDict; locale: string; me: Me; r: Pick<Row, 'id' | 'kind' | 'status' | 'assigneeId' | 'createdBy' | 'title' | 'customer'> }) {
  if (!canToggleTask(me, r) || (r.kind === 'follow_up' && r.status === 'done')) return <TaskStatusBadge d={d} status={r.status} />;
  return <StatusMenu id={r.id} status={r.status} locale={locale} label={put(d.board.statusOf, { title: taskTitle(d, r) })}
    options={TASK_STATUSES.map((s) => ({ value: s, label: d.statuses[s] }))} />;
}

/** Tasks as cards on a phone and as a table from the tablet up. The caller pages the rows (20 a page). */
export function TaskTable({ d, locale, me, rows, labels, hideAssignee }: { d: TasksDict; locale: string; me: Me; rows: Row[]; labels: LabelInfo[]; hideAssignee?: boolean }) {
  const base = `/${locale}/staff/tasks`;
  const b = bulkText(locale);
  const title = (r: Row) => (
    <span className="flex min-w-0 flex-col gap-1">
      <Link href={`${base}/${r.id}`} className="text-ink hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">{taskTitle(d, r)}</Link>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        {r.project && <span>{r.project}</span>}
        {r.customer && r.kind !== 'follow_up' && <span>{r.customer}</span>}
        {r.checkTotal > 0 && <span dir="ltr">☑ {r.checkDone}/{r.checkTotal}</span>}
        {r.repeat !== 'none' && <span>↻ {d.repeats[r.repeat]}</span>}
        <LabelChips ids={r.labelIds} labels={labels} />
      </span>
    </span>
  );
  return (
    <>
      <ul className="flex flex-col md:hidden">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-col gap-2 border-b border-line px-5 py-4 last:border-0">
            <span className="text-[15px]">{title(r)}</span>
            <span className="flex flex-wrap items-center gap-2 text-xs text-body">
              {!hideAssignee && <span className="text-muted">{r.assignee}</span>}
              <PriorityBadge d={d} priority={r.priority} />
              <TaskDue d={d} locale={locale} task={r} />
            </span>
            <RowStatus d={d} locale={locale} me={me} r={r} />
          </li>
        ))}
      </ul>
      <div className="hidden md:block">
      <Bulk ids={rows.map((r) => r.id)} locale={locale} actions={[
        { key: 'status', label: b.status, action: taskBulkAction, field: { name: 'to', placeholder: b.pickStatus, options: TASK_STATUSES.map((s) => ({ value: s, label: d.statuses[s] })) } },
        { key: 'delete', label: b.del, icon: 'trash', action: taskBulkAction, extra: { cmd: 'delete' }, danger: true, confirm: b.confirmDelete },
      ]}>
      <Table head={[<SelectAll key="all" />, d.task, ...(hideAssignee ? [] : [d.assignee]), d.priority, d.due, d.status, '']}>
        {rows.map((r) => {
          const editable = canEditTask(me, r);
          return (
            <tr key={r.id}>
              <td className="w-10"><RowCheck id={r.id} label={taskTitle(d, r)} /></td>
              <td className="max-w-md">{title(r)}</td>
              {!hideAssignee && <td className="whitespace-nowrap">{r.assignee}</td>}
              <td><PriorityBadge d={d} priority={r.priority} /></td>
              <td><TaskDue d={d} locale={locale} task={r} /></td>
              <td className="w-44"><RowStatus d={d} locale={locale} me={me} r={r} /></td>
              <td className="w-28"><RowActions locale={locale} view={`${base}/${r.id}`} edit={editable ? `${base}/${r.id}/edit` : undefined}
                del={editable ? { action: taskBulkAction, id: r.id, extra: { cmd: 'delete' }, confirm: b.confirmDelete } : undefined} /></td>
            </tr>
          );
        })}
      </Table>
      </Bulk>
      </div>
    </>
  );
}

/** A labelled control in a filter bar. */
export function FilterField({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <label className={cx('flex min-w-0 flex-col gap-2', className)}><span className="text-xs text-muted">{label}</span>{children}</label>;
}
