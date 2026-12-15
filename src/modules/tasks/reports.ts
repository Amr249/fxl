import 'server-only';
import { sql, type SQL } from 'drizzle-orm';
import { getDb } from '@/db';
import { fmtDate } from '@/lib/format';
import { ksaNoon } from '@/modules/crm/dates';
import { taskTitle, type TaskReport, type TasksDict } from './i18n';
import { addDays, taskToday } from './repo';

// Management's task reports. One builder per report returns a plain table (head + rows of text), so the page and the
// CSV export show exactly the same numbers. The page asks for one page of 20 rows; the export for everything.
export type ReportFilter = { from?: string; to?: string; projectId?: string; staffId?: string; days?: 7 | 30 };
export type ReportTable = {
  head: string[]; rows: (string | number)[][]; total: number;
  /** For each row, where its first cell links to: a task or a project id. */
  ids: (string | null)[]; link: 'task' | 'project' | null;
  summaries: { title: string; head: string[]; rows: (string | number)[][] }[];
};
type Page = { limit: number; offset: number };
const EXPORT_MAX = 5000;

type TaskLine = { id: string; title: string; kind: string; customer: string | null; assignee: string; project: string | null; dueOn: string; priority: string; n?: number; at?: string };

export async function buildReport(r: TaskReport, f: ReportFilter, d: TasksDict, locale: string, page: Page | null): Promise<ReportTable> {
  const db = await getDb();
  const today = taskToday();
  const lim = page ? sql`limit ${page.limit} offset ${page.offset}` : sql`limit ${EXPORT_MAX}`;
  const proj = f.projectId ? sql`and t.project_id = ${f.projectId}::uuid` : sql``;
  const staff = f.staffId ? sql`and t.assignee_id = ${f.staffId}::uuid` : sql``;
  const due = sql`${f.from ? sql`and t.due_on >= ${f.from}::date` : sql``} ${f.to ? sql`and t.due_on <= ${f.to}::date` : sql``}`;
  const day = (v: string | null) => (v ? fmtDate(ksaNoon(v), locale) : '—');
  const rowsOf = async <T,>(q: SQL) => (await db.execute(q)).rows as T[];
  const from = sql`from staff_tasks t join staff_users u on u.id = t.assignee_id left join customers c on c.id = t.customer_id left join task_projects p on p.id = t.project_id`;
  const line = sql`t.id, t.title, t.kind, c.full_name as customer, u.name as assignee, p.name as project, t.due_on::text as "dueOn", t.priority`;
  const total = async (w: SQL) => Number((await rowsOf<{ n: number }>(sql`select count(*)::int as n from staff_tasks t where ${w}`))[0]?.n ?? 0);
  const byEmployee = (w: SQL, extra: SQL = sql``) => rowsOf<{ name: string; n: number; m: number | null }>(sql`select u.name, count(*)::int as n ${extra} from staff_tasks t join staff_users u on u.id = t.assignee_id where ${w} group by u.id, u.name order by n desc, u.name limit 50`);

  if (r === 'working' || r === 'late' || r === 'waiting') {
    const w = r === 'working' ? sql`t.status = 'in_progress' ${proj} ${staff} ${due}`
      : r === 'late' ? sql`t.status <> 'done' and t.due_on < ${today}::date ${proj} ${staff} ${due}`
      : sql`t.status = 'waiting' ${proj} ${staff} ${due}`;
    const extra = r === 'late' ? sql`, (${today}::date - t.due_on)::int as n`
      : r === 'waiting' ? sql`, (${today}::date - (t.updated_at at time zone 'Asia/Riyadh')::date)::int as n, (t.updated_at at time zone 'Asia/Riyadh')::date::text as at` : sql``;
    const orderBy = r === 'waiting' ? sql`t.updated_at, t.id` : sql`u.name, t.due_on, t.id`;
    const [list, n, emp, prj] = await Promise.all([
      rowsOf<TaskLine>(sql`select ${line} ${extra} ${from} where ${w} order by ${orderBy} ${lim}`),
      total(w),
      r === 'waiting' ? [] : byEmployee(w, r === 'late' ? sql`, max(${today}::date - t.due_on)::int as m` : sql`, null::int as m`),
      r === 'late' ? rowsOf<{ name: string | null; n: number; m: number }>(sql`select p.name, count(*)::int as n, max(${today}::date - t.due_on)::int as m from staff_tasks t left join task_projects p on p.id = t.project_id where ${w} group by p.id, p.name order by n desc limit 50`) : [],
    ]);
    const head = [d.rep.employee, d.task, d.project, d.priority, d.due, ...(r === 'late' ? [d.rep.daysLate] : r === 'waiting' ? [d.rep.lastActivity, d.rep.waitingDays] : [])];
    return {
      head, total: n, link: 'task', ids: list.map((x) => x.id),
      rows: list.map((x) => [x.assignee, taskTitle(d, x), x.project ?? '—', d.priorities[x.priority] ?? x.priority, day(x.dueOn), ...(r === 'late' ? [x.n ?? 0] : r === 'waiting' ? [day(x.at ?? null), x.n ?? 0] : [])]),
      summaries: [
        ...(emp.length ? [{ title: d.rep.byEmployee, head: [d.rep.employee, d.rep.count, ...(r === 'late' ? [d.rep.maxLate] : [])], rows: emp.map((e) => [e.name, e.n, ...(r === 'late' ? [e.m ?? 0] : [])]) }] : []),
        ...(prj.length ? [{ title: d.rep.byProject, head: [d.rep.project, d.rep.count, d.rep.maxLate], rows: prj.map((e) => [e.name ?? d.rep.noProject, e.n, e.m]) }] : []),
      ],
    };
  }

  if (r === 'projects') {
    const pw = f.projectId ? sql`p.id = ${f.projectId}::uuid` : sql`p.status <> 'archived'`;
    type P = { id: string; name: string; status: string; total: number; todo: number; inProgress: number; waiting: number; done: number; late: number; members: string | null };
    const [list, n] = await Promise.all([
      rowsOf<P>(sql`
        select p.id, p.name, p.status,
          count(t.id)::int as total,
          count(t.id) filter (where t.status = 'todo')::int as todo,
          count(t.id) filter (where t.status = 'in_progress')::int as "inProgress",
          count(t.id) filter (where t.status = 'waiting')::int as waiting,
          count(t.id) filter (where t.status = 'done')::int as done,
          count(t.id) filter (where t.status <> 'done' and t.due_on < ${today}::date)::int as late,
          (select string_agg(m.name, '، ' order by m.name) from task_project_members pm join staff_users m on m.id = pm.staff_id where pm.project_id = p.id) as members
        from task_projects p left join staff_tasks t on t.project_id = p.id ${staff} ${due}
        where ${pw} group by p.id, p.name, p.status order by p.name, p.id ${lim}`),
      rowsOf<{ n: number }>(sql`select count(*)::int as n from task_projects p where ${pw}`).then((x) => Number(x[0]?.n ?? 0)),
    ]);
    return {
      head: [d.project, d.proj.status, d.proj.progress, d.rep.total, d.statuses.todo, d.statuses.in_progress, d.statuses.waiting, d.statuses.done, d.rep.lateCount, d.rep.members],
      total: n, link: 'project', ids: list.map((x) => x.id), summaries: [],
      rows: list.map((x) => [x.name, d.proj.statuses[x.status] ?? x.status, `${x.total ? Math.round((x.done / x.total) * 100) : 0}%`, x.total, x.todo, x.inProgress, x.waiting, x.done, x.late, x.members ?? '—']),
    };
  }

  // completed: done inside the period (Saudi days), per employee
  const to = f.days ? today : f.to ?? today;
  const since = f.days ? addDays(today, -(f.days - 1)) : f.from ?? addDays(today, -29);
  const doneDay = sql`(t.done_at at time zone 'Asia/Riyadh')::date`;
  const w = sql`t.status = 'done' and t.done_at is not null and ${doneDay} between ${since}::date and ${to}::date ${proj} ${staff}`;
  const [list, n, all] = await Promise.all([
    rowsOf<{ name: string; n: number; onTime: number }>(sql`select u.name, count(*)::int as n, count(*) filter (where ${doneDay} <= t.due_on)::int as "onTime" from staff_tasks t join staff_users u on u.id = t.assignee_id where ${w} group by u.id, u.name order by n desc, u.name, u.id ${lim}`),
    rowsOf<{ n: number }>(sql`select count(distinct t.assignee_id)::int as n from staff_tasks t where ${w}`).then((x) => Number(x[0]?.n ?? 0)),
    total(w),
  ]);
  return {
    head: [d.rep.employee, d.rep.completed, d.rep.onTime, d.rep.lateDone], total: n, link: null, ids: list.map(() => null),
    rows: list.map((x) => [x.name, x.n, x.onTime, x.n - x.onTime]),
    summaries: [{ title: `${day(since)} – ${day(to)}`, head: [d.rep.total], rows: [[all]] }],
  };
}

/** CSV with a BOM (Excel reads Arabic correctly). A cell that starts like a formula is made plain text. */
export function reportCsv(t: ReportTable) {
  const cell = (v: string | number) => {
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s) && typeof v !== 'number') s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [t.head, ...t.rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The report filters from the address, each one checked. Shared by the reports page and the CSV route. */
export function readReportFilter(sp: URLSearchParams): ReportFilter {
  const g = (k: string) => sp.get(k) ?? '';
  return {
    from: DAY.test(g('from')) ? g('from') : undefined, to: DAY.test(g('to')) ? g('to') : undefined,
    projectId: UUID.test(g('project')) ? g('project') : undefined, staffId: UUID.test(g('who')) ? g('who') : undefined,
    days: g('days') === '7' ? 7 : g('days') === '30' ? 30 : undefined,
  };
}

