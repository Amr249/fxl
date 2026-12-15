import { redirect } from 'next/navigation';
import { searchQ } from '@/lib/search';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { labelDeleteAction } from '@/modules/tasks/actions';
import { LabelForm } from '@/modules/tasks/components';
import { put, tasksDict } from '@/modules/tasks/i18n';
import { tasksRepo } from '@/modules/tasks/repo';
import { PAGE_SIZE, pageOf, qs, TasksNav } from '@/modules/tasks/ui';
import { Card, EmptyState, IconButton, PageHead, SearchBox } from '@/ui';
import { ActionForm } from '@/ui/toast';

// The list of task labels and their colours: management only.
export default async function TaskLabelsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale, ['admin']);
  const d = tasksDict(locale);
  const page = pageOf(sp.page);
  const q = searchQ(sp.q);
  const sd = staffDict(locale);
  const { rows, total } = await tasksRepo.labelsWithUse(page, PAGE_SIZE, q);
  const href = (p: number) => `/${locale}/staff/tasks/labels${qs({ q, page: p > 1 && p })}`;
  if (!rows.length && total > 0 && page > 1) redirect(href(Math.ceil(total / PAGE_SIZE)));
  return (
    <>
      <PageHead title={d.title} />
      <TasksNav d={d} locale={locale} me={me} active="labels" />
      <Card className="mb-4" label={d.lab.add}><LabelForm d={d} locale={locale} /></Card>
      <Card pad={false} title={d.lab.title}>
        <SearchBox action={`/${locale}/staff/tasks/labels`} q={q} placeholder={d.find.labels} clearLabel={sd.search.clear} className="border-b border-line px-5 pb-5 sm:px-6" />
        {rows.length ? (
          <>
            <ul className="flex flex-col">
              {rows.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3 last:border-0 sm:px-6">
                  <div className="min-w-0 flex-1"><LabelForm key={`${l.id}${l.name}${l.color}`} d={d} locale={locale} label={l} /></div>
                  <span className="text-xs text-muted">{put(d.lab.used, { n: l.used })}</span>
                  <ActionForm action={labelDeleteAction}>
                    <input type="hidden" name="locale" value={locale} />
                    <input type="hidden" name="id" value={l.id} />
                    <IconButton type="submit" name="close" label={`${d.delete}: ${l.name}`} tone="plain" />
                  </ActionForm>
                </li>
              ))}
            </ul>
            <Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={href} />
          </>
        ) : <div className="p-5 sm:p-6"><EmptyState title={q ? sd.search.none : d.lab.empty} icon={q ? 'search' : 'filter'} /></div>}
      </Card>
    </>
  );
}
