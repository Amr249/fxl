import { RowActions } from '@/ui/table-kit';
import Link from '@/ui/link';
import { redirect } from 'next/navigation';
import { searchQ } from '@/lib/search';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { tasksDict } from '@/modules/tasks/i18n';
import { tasksRepo } from '@/modules/tasks/repo';
import { PAGE_SIZE, pageOf, qs, TasksNav } from '@/modules/tasks/ui';
import { Card, EmptyState, PageHead, SearchBox, Table } from '@/ui';

// Workload per employee. Management only (everyone else is sent to the console home by requireStaff).
export default async function TaskTeamPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale, ['admin']);
  const d = tasksDict(locale);
  const sd = staffDict(locale);
  const base = `/${locale}/staff/tasks`;
  const page = pageOf(sp.page);
  const q = searchQ(sp.q);
  const { rows, total } = await tasksRepo.workload(page, PAGE_SIZE, q);
  const href = (p: number) => `${base}/team${qs({ q, page: p > 1 && p })}`;
  if (!rows.length && total > 0 && page > 1) redirect(href(Math.ceil(total / PAGE_SIZE)));
  const n = (v: number, to: string, hot?: boolean) => <Link href={to} className={hot && v ? 'text-accent-text hover:underline' : 'text-ink hover:text-primary'}>{v}</Link>;
  return (
    <>
      <PageHead title={d.title} />
      <TasksNav d={d} locale={locale} me={me} active="team" />
      <Card pad={false} title={d.team.title}>
        <SearchBox action={`${base}/team`} q={q} placeholder={d.find.team} clearLabel={sd.search.clear} className="border-b border-line px-5 pb-5 sm:px-6" />
        {rows.length ? (
          <>
            <Table head={[d.team.employee, d.team.open, d.team.inProgress, d.team.overdue, d.team.doneWeek, '']}>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><span className="flex flex-col"><span className="text-ink">{r.name}</span><span className="text-xs text-muted">{sd.roles[r.role] ?? r.role}</span></span></td>
                  <td className="tabular-nums">{n(r.open, `${base}/list${qs({ who: r.id, status: 'open' })}`)}</td>
                  <td className="tabular-nums">{n(r.inProgress, `${base}/list${qs({ who: r.id, status: 'in_progress' })}`)}</td>
                  <td className="tabular-nums">{n(r.overdue, `${base}/list${qs({ who: r.id, status: 'late' })}`, true)}</td>
                  <td className="tabular-nums">{n(r.doneWeek, `${base}/list${qs({ who: r.id, status: 'done', sort: 'updated' })}`)}</td>
                  <td className="w-12"><RowActions locale={locale} view={`${base}/list${qs({ who: r.id })}`} /></td>
                </tr>
              ))}
            </Table>
            <Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={href} />
          </>
        ) : <div className="p-5 sm:p-6"><EmptyState title={q ? sd.search.none : d.team.empty} icon={q ? 'search' : 'user'} /></div>}
      </Card>
    </>
  );
}
