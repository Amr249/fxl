import { notFound, redirect } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { searchQ } from '@/lib/search';
import { ksaNoon } from '@/modules/crm/dates';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { canEditProject, isTasksAdmin } from '@/modules/tasks/access';
import { put, tasksDict } from '@/modules/tasks/i18n';
import { tasksRepo } from '@/modules/tasks/repo';
import { PAGE_SIZE, pageOf, ProgressBar, qs, TasksNav, TaskTable, UUID } from '@/modules/tasks/ui';
import { Badge, ButtonLink, Card, EmptyState, Frame, InfoGrid, PageHead, SearchBox, Stat, Tag } from '@/ui';

// One project: progress, members and its tasks. Members and management only; anyone else gets "not found".
export default async function ProjectPage({ params, searchParams }: { params: Promise<{ locale: string; pid: string }>; searchParams: Promise<{ q?: string; page?: string }> }) {
  const { locale, pid } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale);
  if (!UUID.test(pid)) notFound();
  const [p, member] = await Promise.all([tasksRepo.project(pid), isTasksAdmin(me) ? true : tasksRepo.isMember(pid, me.id)]);
  if (!p || !member) notFound();
  const d = tasksDict(locale);
  const base = `/${locale}/staff/tasks`;
  const page = pageOf(sp.page);
  const q = searchQ(sp.q);
  const sd = staffDict(locale);
  const [members, c, { rows, total }, labels] = await Promise.all([
    tasksRepo.members(pid), tasksRepo.projectCounts(pid),
    tasksRepo.list(me, { projectId: pid, q }, { sort: 'status', page, size: PAGE_SIZE }), tasksRepo.labels(),
  ]);
  const href = (n: number) => `${base}/projects/${pid}${qs({ q, page: n > 1 && n })}`;
  if (!rows.length && total > 0 && page > 1) redirect(href(Math.ceil(total / PAGE_SIZE)));
  const day = (v: string | null) => (v ? fmtDate(ksaNoon(v), locale) : '—');
  return (
    <>
      <PageHead title={p.name} back={{ href: `${base}/projects`, label: d.proj.title }} sub={p.description && <span className="whitespace-pre-wrap">{p.description}</span>} action={
        <>
          {canEditProject(me, p) && <ButtonLink href={`${base}/projects/${pid}/edit`} variant="outline" icon={false}>{d.edit}</ButtonLink>}
          <ButtonLink href={`${base}/board?project=${pid}&who=all`} variant="outline" icon={false}>{d.proj.board}</ButtonLink>
          {p.status !== 'archived' && <ButtonLink href={`${base}/new?project=${pid}`} variant="accent" icon="plus">{d.proj.newTask}</ButtonLink>}
        </>
      } />
      <TasksNav d={d} locale={locale} me={me} active="projects" />
      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <InfoGrid cols={4} items={[
            { label: d.proj.status, value: <Badge tone={p.status === 'active' ? 'primary' : p.status === 'done' ? 'success' : p.status === 'on_hold' ? 'warning' : 'muted'}>{d.proj.statuses[p.status]}</Badge> },
            { label: d.proj.owner, value: p.owner }, { label: d.proj.start, value: day(p.startOn) }, { label: d.proj.end, value: day(p.endOn) },
          ]} />
          <div className="mt-5 flex flex-col gap-2">
            <span className="text-xs text-muted">{d.proj.progress} · {put(d.proj.tasksDone, { done: c.done, n: c.total })}</span>
            <ProgressBar done={c.done} total={c.total} label={d.proj.progress} />
          </div>
        </Card>
        <Card label={d.proj.members}>
          <div className="flex flex-wrap gap-1.5">{members.map((m) => <Tag key={m.id} selected={m.id === p.ownerId}>{m.name}</Tag>)}</div>
        </Card>
      </div>
      <Frame cols={4} className="mb-4 xl:grid-cols-5">
        <Stat compact label={d.statuses.todo} value={c.todo} />
        <Stat compact label={d.statuses.in_progress} value={c.inProgress} tone="primary" />
        <Stat compact label={d.statuses.waiting} value={c.waiting} />
        <Stat compact label={d.statuses.done} value={c.done} />
        <Stat compact label={d.overdue} value={c.late} tone={c.late ? 'accent' : 'plain'} />
      </Frame>
      <Card pad={false} title={d.proj.tasks}>
        {(c.total > 0 || q) && <SearchBox action={`${base}/projects/${pid}`} q={q} placeholder={d.find.tasks} clearLabel={sd.search.clear} className="border-b border-line px-5 pb-5 sm:px-6" />}
        {rows.length ? (
          <>
            <TaskTable d={d} locale={locale} me={me} rows={rows} labels={labels} />
            <Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={href} />
          </>
        ) : <div className="p-5 sm:p-6"><EmptyState title={q ? sd.search.none : d.proj.noTasks} icon={q ? 'search' : 'calendar'} /></div>}
      </Card>
    </>
  );
}
