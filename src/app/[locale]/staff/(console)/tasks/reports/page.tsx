import Link from '@/ui/link';
import { redirect } from 'next/navigation';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { TASK_REPORTS, tasksDict } from '@/modules/tasks/i18n';
import { buildReport, readReportFilter } from '@/modules/tasks/reports';
import { tasksRepo } from '@/modules/tasks/repo';
import { FilterField, PAGE_SIZE, pageOf, qs, TasksNav } from '@/modules/tasks/ui';
import { ButtonLink, Card, EmptyState, Input, LiveFilter, PageHead, Select, TabLinks, Table } from '@/ui';

// Management's task reports. The same builder feeds the table here and the CSV export, so the numbers agree.
export default async function TaskReportsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale, ['admin']);
  const d = tasksDict(locale);
  const base = `/${locale}/staff/tasks`;
  const r = TASK_REPORTS.find((x) => x === sp.r) ?? 'working';
  const f = readReportFilter(new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === 'string')));
  if (r === 'completed' && !f.days && !f.from) f.days = 7;
  const page = pageOf(sp.page);
  const [table, staff, projects] = await Promise.all([
    buildReport(r, f, d, locale, { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }), tasksRepo.assignees(true), tasksRepo.projectOptionsAll(me),
  ]);
  const keep = { who: f.staffId, project: f.projectId, from: f.from, to: f.to, days: r === 'completed' ? f.days : undefined };
  const href = (p: number, rep = r) => `${base}/reports${qs({ r: rep !== 'working' && rep, ...keep, page: p > 1 && p })}`;
  if (!table.rows.length && table.total > 0 && page > 1) redirect(href(Math.ceil(table.total / PAGE_SIZE)));
  const R = d.rep;
  return (
    <>
      <PageHead title={R.title} action={<ButtonLink href={`/api/staff/tasks/report${qs({ r, locale, ...keep })}`} prefetch={false} variant="outline" icon="download">{R.csv}</ButtonLink>} />
      <TasksNav d={d} locale={locale} me={me} active="reports" />
      <div className="mb-3"><TabLinks tabs={TASK_REPORTS.map((x) => ({ href: `${base}/reports${qs({ r: x !== 'working' && x, who: f.staffId, project: f.projectId })}`, label: R.tabs[x], active: x === r }))} /></div>
      <Card pad={false} className="mb-4">
        <LiveFilter key={r} action={`${base}/reports`} className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3 sm:p-6 lg:grid-cols-5" clear={{ label: d.filters.clear, className: 'h-12 self-end rounded-xs bg-bg px-4 text-sm text-ink hover:bg-tint hover:text-primary' }}>
          {r !== 'working' && <input type="hidden" name="r" value={r} />}
          <FilterField label={R.employee}>
            <Select name="who" defaultValue={f.staffId ?? ''}><option value="">{d.all}</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          </FilterField>
          <FilterField label={R.project}>
            <Select name="project" defaultValue={f.projectId ?? ''}><option value="">{d.all}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
          </FilterField>
          {r === 'completed' && (
            <FilterField label={R.period}>
              <Select name="days" defaultValue={f.days ? String(f.days) : 'x'}><option value="7">{R.days7}</option><option value="30">{R.days30}</option><option value="x">{R.custom}</option></Select>
            </FilterField>
          )}
          <FilterField label={d.filters.from}><Input name="from" type="date" defaultValue={f.from ?? ''} /></FilterField>
          <FilterField label={d.filters.to}><Input name="to" type="date" defaultValue={f.to ?? ''} /></FilterField>
        </LiveFilter>
        <p className="border-t border-line px-5 py-3 text-xs text-muted sm:px-6">{R.dateHint}</p>
      </Card>
      {table.summaries.length > 0 && (
        <div className="mb-4 grid gap-4 lg:grid-cols-2">
          {table.summaries.map((s) => (
            <Card key={s.title} pad={false} label={s.title}>
              <Table head={s.head}>{s.rows.slice(0, PAGE_SIZE).map((row, i) => <tr key={i}>{row.map((c, k) => <td key={k} className={typeof c === 'number' ? 'tabular-nums' : undefined}>{c}</td>)}</tr>)}</Table>
            </Card>
          ))}
        </div>
      )}
      <Card pad={false} title={R.tabs[r]}>
        {table.rows.length ? (
          <>
            <Table head={table.head}>
              {table.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((c, k) => {
                    const id = table.ids[i];
                    const linkAt = table.link === 'task' ? 1 : 0;
                    return (
                      <td key={k} className={typeof c === 'number' ? 'tabular-nums' : k === linkAt ? 'max-w-md' : 'whitespace-nowrap'}>
                        {id && table.link && k === linkAt ? <Link href={table.link === 'task' ? `${base}/${id}` : `${base}/projects/${id}`} className="text-ink hover:text-primary">{c}</Link> : c}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </Table>
            <Pager d={staffDict(locale)} page={page} total={table.total} size={PAGE_SIZE} href={(p) => href(p)} />
          </>
        ) : <div className="p-5 sm:p-6"><EmptyState title={R.empty} icon="document" /></div>}
      </Card>
    </>
  );
}
