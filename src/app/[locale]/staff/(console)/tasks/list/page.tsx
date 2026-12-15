import { redirect } from 'next/navigation';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { tasksDict } from '@/modules/tasks/i18n';
import { readTaskQuery, TaskFilters, type TaskSearch } from '@/modules/tasks/query';
import { tasksRepo } from '@/modules/tasks/repo';
import { PAGE_SIZE, pageOf, qs, TasksNav, TaskTable } from '@/modules/tasks/ui';
import { ButtonLink, Card, EmptyState, PageHead } from '@/ui';

// The list: every task I may see, with filters, search and sorting kept in the address. 20 rows a page.
export default async function TaskListPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<TaskSearch> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale);
  const d = tasksDict(locale);
  const base = `/${locale}/staff/tasks`;
  const q = await readTaskQuery(me, sp, { defaultWho: 'all' });
  const page = pageOf(sp.page);
  const { rows, total } = await tasksRepo.list(me, q.f, { sort: q.raw.sort || 'due', page, size: PAGE_SIZE });
  const href = (p: number) => `${base}/list${qs({ ...q.raw, page: p > 1 && p })}`;
  if (!rows.length && total > 0 && page > 1) redirect(href(Math.ceil(total / PAGE_SIZE)));
  return (
    <>
      <PageHead title={d.title} action={<ButtonLink href={`${base}/new`} variant="accent" icon="plus">{d.newTask}</ButtonLink>} />
      <TasksNav d={d} locale={locale} me={me} active="list" />
      <Card pad={false}>
        <TaskFilters d={d} action={`${base}/list`} q={q} fields={['q', 'who', 'project', 'status', 'priority', 'label', 'from', 'to', 'sort']} defaultWho="all" hidden={{ batch: q.raw.batch }} />
        {rows.length ? (
          <>
            <TaskTable d={d} locale={locale} me={me} rows={rows} labels={q.labels} />
            <Pager d={staffDict(locale)} page={page} total={total} size={PAGE_SIZE} href={href} />
          </>
        ) : <div className="p-5 sm:p-6"><EmptyState title={q.raw.q ? staffDict(locale).search.none : d.empty} icon={q.raw.q ? 'search' : 'calendar'} /></div>}
      </Card>
    </>
  );
}
