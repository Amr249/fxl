import Link from '@/ui/link';
import { redirect } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { searchQ } from '@/lib/search';
import { ksaNoon } from '@/modules/crm/dates';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { put, PROJECT_STATUSES, tasksDict } from '@/modules/tasks/i18n';
import { canEditProject } from '@/modules/tasks/access';
import { projectStatusAction } from '@/modules/tasks/actions';
import { bulkText } from '@/modules/staff/bulk-i18n';
import { Bulk, InlineSelect, RowActions, RowCheck, SelectAll } from '@/ui/table-kit';
import { tasksRepo } from '@/modules/tasks/repo';
import { PAGE_SIZE, pageOf, ProgressBar, qs, TasksNav } from '@/modules/tasks/ui';
import { Badge, ButtonLink, Card, EmptyState, PageHead, SearchBox, Table, TextLink, type BadgeTone } from '@/ui';

const TONE: Record<string, BadgeTone> = { active: 'primary', on_hold: 'warning', done: 'success', archived: 'muted' };

// Projects: every employee creates them; management sees all, everyone else the ones they are a member of.
export default async function ProjectsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ archived?: string; q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale);
  const d = tasksDict(locale);
  const base = `/${locale}/staff/tasks/projects`;
  const archived = sp.archived === '1';
  const page = pageOf(sp.page);
  const q = searchQ(sp.q);
  const sd = staffDict(locale);
  const { rows, total } = await tasksRepo.projects(me, { archived, q, page, size: PAGE_SIZE });
  const href = (p: number) => `${base}${qs({ archived: archived && 1, q, page: p > 1 && p })}`;
  if (!rows.length && total > 0 && page > 1) redirect(href(Math.ceil(total / PAGE_SIZE)));
  const day = (v: string | null) => (v ? fmtDate(ksaNoon(v), locale) : '—');
  const b = bulkText(locale);
  const statusOptions = PROJECT_STATUSES.map((x) => ({ value: x, label: d.proj.statuses[x] }));
  return (
    <>
      <PageHead title={d.title} action={<ButtonLink href={`${base}/new`} variant="accent" icon="plus">{d.proj.new}</ButtonLink>} />
      <TasksNav d={d} locale={locale} me={me} active="projects" />
      <Card pad={false} title={d.proj.title} action={<TextLink href={`${base}${qs({ archived: !archived && 1, q })}`}>{archived ? d.proj.hideArchived : d.proj.showArchived}</TextLink>}>
        <SearchBox action={base} q={q} placeholder={d.find.projects} clearLabel={sd.search.clear} keep={{ archived: archived && 1 }} className="border-b border-line px-5 pb-5 sm:px-6" />
        {rows.length ? (
          <>
            <ul className="flex flex-col md:hidden">
              {rows.map((p) => (
                <li key={p.id} className="flex flex-col gap-2 border-b border-line px-5 py-4 last:border-0">
                  <Link href={`${base}/${p.id}`} className="text-[15px] text-ink hover:text-primary">{p.name}</Link>
                  <span className="flex flex-wrap items-center gap-2 text-xs text-muted"><Badge tone={TONE[p.status] ?? 'muted'}>{d.proj.statuses[p.status]}</Badge>{p.owner} · {put(d.proj.tasksDone, { done: p.done, n: p.total })}</span>
                  <ProgressBar done={p.done} total={p.total} label={d.proj.progress} />
                </li>
              ))}
            </ul>
            <div className="hidden md:block">
            <Bulk ids={rows.filter((p) => canEditProject(me, p)).map((p) => p.id)} locale={locale} actions={[
              { key: 'status', label: b.status, action: projectStatusAction, field: { name: 'status', placeholder: b.pickStatus, options: statusOptions } },
            ]}>
            <Table head={[<SelectAll key="all" />, d.project, d.proj.owner, d.proj.status, d.proj.progress, d.proj.tasks, d.proj.members, d.proj.end, '']}>
              {rows.map((p) => {
                const editable = canEditProject(me, p);
                return (
                <tr key={p.id}>
                  <td className="w-10">{editable && <RowCheck id={p.id} label={p.name} />}</td>
                  <td className="max-w-sm"><Link href={`${base}/${p.id}`} className="text-ink hover:text-primary">{p.name}</Link></td>
                  <td className="whitespace-nowrap">{p.owner}</td>
                  <td>{editable
                    ? <InlineSelect action={projectStatusAction} id={p.id} name="status" value={p.status} locale={locale} label={d.proj.status} options={statusOptions}
                        tones={{ done: 'good', active: 'good', on_hold: 'warn' }} />
                    : <Badge tone={TONE[p.status] ?? 'muted'}>{d.proj.statuses[p.status]}</Badge>}</td>
                  <td><ProgressBar done={p.done} total={p.total} label={d.proj.progress} /></td>
                  <td className="tabular-nums" dir="ltr">{p.done}/{p.total}</td>
                  <td className="tabular-nums">{p.members}</td>
                  <td className="whitespace-nowrap">{day(p.endOn)}</td>
                  <td className="w-20"><RowActions locale={locale} view={`${base}/${p.id}`} edit={editable ? `${base}/${p.id}/edit` : undefined} /></td>
                </tr>
                );
              })}
            </Table>
            </Bulk>
            </div>
            <Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={href} />
          </>
        ) : <div className="p-5 sm:p-6"><EmptyState title={q ? sd.search.none : d.proj.empty} icon={q ? 'search' : 'package'} /></div>}
      </Card>
    </>
  );
}
