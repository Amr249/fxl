import { redirect } from 'next/navigation';
import { searchQ } from '@/lib/search';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { tasksDict } from '@/modules/tasks/i18n';
import { addDays, tasksRepo, taskToday, type TaskQuery } from '@/modules/tasks/repo';
import { PAGE_SIZE, pageOf, qs, TasksNav, TaskTable } from '@/modules/tasks/ui';
import { ButtonLink, Card, EmptyState, PageHead, SearchBox, TabLinks } from '@/ui';

const SECTIONS = ['today', 'overdue', 'upcoming', 'done'] as const;
type Section = (typeof SECTIONS)[number];

// My tasks: what is due today, overdue, coming up, and done. "Created by me" shows the tasks this employee gave out.
export default async function MyTasksPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ s?: string; scope?: string; tab?: string; status?: string; q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale);
  const d = tasksDict(locale);
  const base = `/${locale}/staff/tasks`;
  // links from before the views existed
  if (sp.tab === 'all') redirect(`${base}/list${qs({ status: sp.status === 'overdue' ? 'late' : sp.status === 'done' ? 'done' : 'open' })}`);
  const scope = sp.scope === 'created' || sp.tab === 'created' ? 'created' : 'mine';
  const counts = await tasksRepo.mineCounts(me, scope);
  // with nothing chosen: what is due today, else what is overdue, else what is coming
  const s: Section = SECTIONS.find((x) => x === sp.s) ?? (counts.today ? 'today' : counts.overdue ? 'overdue' : counts.upcoming ? 'upcoming' : 'today');
  const page = pageOf(sp.page);
  const q = searchQ(sp.q); // looks through the whole section, not only the page shown
  const sd = staffDict(locale);
  const today = taskToday();
  const whose: TaskQuery = scope === 'created' ? { createdBy: me.id } : { who: me.id };
  const f: TaskQuery = s === 'done' ? { ...whose, status: 'done' } : s === 'overdue' ? { ...whose, late: true } : s === 'today' ? { ...whose, open: true, from: today, to: today } : { ...whose, open: true, from: addDays(today, 1) };
  const { rows, total } = await tasksRepo.list(me, { ...f, q }, { sort: s === 'done' ? 'done' : 'due', page, size: PAGE_SIZE });
  const href = (p: number, sec: Section = s, sc = scope) => `${base}${qs({ scope: sc === 'created' && 'created', s: sec, q, page: p > 1 && p })}`;
  if (!rows.length && total > 0 && page > 1) redirect(href(Math.ceil(total / PAGE_SIZE)));
  const labels = rows.some((r) => r.labelIds) ? await tasksRepo.labels() : [];

  return (
    <>
      <PageHead title={d.title} action={<ButtonLink href={`${base}/new`} variant="accent" icon="plus">{d.newTask}</ButtonLink>} />
      <TasksNav d={d} locale={locale} me={me} active="my" />
      <div className="mb-3 flex flex-wrap gap-3">
        <TabLinks tabs={(['mine', 'created'] as const).map((sc) => ({ href: `${base}${qs({ scope: sc === 'created' && 'created' })}`, label: d.my[sc], active: sc === scope }))} />
        <TabLinks tabs={SECTIONS.map((x) => ({ href: href(1, x), label: d.my[x], active: x === s, count: counts[x] }))} />
      </div>
      <Card pad={false}>
        <SearchBox action={base} q={q} placeholder={d.find.tasks} clearLabel={sd.search.clear} keep={{ scope: scope === 'created' && 'created', s }} />
        {rows.length ? (
          <>
            <TaskTable d={d} locale={locale} me={me} rows={rows} labels={labels} hideAssignee={scope === 'mine'} />
            <Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={(p) => href(p)} />
          </>
        ) : <div className="p-5 sm:p-6"><EmptyState title={q ? sd.search.none : d.empty} icon={q ? 'search' : 'calendar'} /></div>}
      </Card>
    </>
  );
}
