import { fmtDate } from '@/lib/format';
import { PAGE_SIZE, pageHref, pageNo, pageSlice } from '@/lib/paging';
import { searchQ, searchRows } from '@/lib/search';
import { listArticles } from '@/modules/assistant/articles';
import { articlesDict } from '@/modules/assistant/articles-i18n';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { SettingsTabs } from '@/modules/staff/settings-tabs';
import { Pager } from '@/modules/staff/ui';
import { Badge, ButtonLink, Card, EmptyState, PageHead, SearchBox, Table } from '@/ui';
import Link from '@/ui/link';

// What the staff assistant knows about the company. Management writes it; the assistant quotes it.
export default async function ArticlesPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; page?: string }> }) {
  const { locale } = await params;
  await requireStaff(locale, ['admin']);
  const t = articlesDict(locale);
  const sd = staffDict(locale);
  const base = `/${locale}/staff/articles`;
  const sp = await searchParams;
  const q = searchQ(sp.q);
  const { rows, total, page } = pageSlice(searchRows(await listArticles(), q, (x) => [x.title, x.body]), pageNo(sp.page));
  return (
    <>
      <PageHead title={t.title} action={<ButtonLink href={`${base}/new`} variant="accent" size="sm" icon="plus">{t.add}</ButtonLink>} />
      <SettingsTabs locale={locale} admin active="articles" />
      <Card className="min-w-0 !p-0">
        <SearchBox action={base} q={q} placeholder={t.find} clearLabel={sd.search.clear} />
        {total === 0 ? <div className="p-6"><EmptyState title={q ? sd.search.none : t.empty} icon={q ? 'search' : 'document'} /></div> : (
          <Table head={[t.name, t.active, t.updated, t.by]}>
            {rows.map((x) => (
              <tr key={x.id} className="relative cursor-pointer">
                <td><Link href={`${base}/${x.id}`} className="text-[15px] text-ink after:absolute after:inset-0 hover:text-primary">{x.title}</Link></td>
                <td><Badge tone={x.active ? 'success' : 'warning'}>{x.active ? t.on : t.off}</Badge></td>
                <td className="whitespace-nowrap text-muted">{fmtDate(x.updatedAt, locale)}</td>
                <td className="text-body">{x.updatedBy ?? t.system}</td>
              </tr>
            ))}
          </Table>
        )}
        {total > PAGE_SIZE && <Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={pageHref(base, { q })} />}
      </Card>
    </>
  );
}
