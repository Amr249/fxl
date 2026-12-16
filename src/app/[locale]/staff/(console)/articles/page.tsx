import { fmtDate } from '@/lib/format';
import { PAGE_SIZE, pageHref, pageNo, pageSlice } from '@/lib/paging';
import { searchQ, searchRows } from '@/lib/search';
import { listArticles } from '@/modules/assistant/articles';
import { articlesDict } from '@/modules/assistant/articles-i18n';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { SettingsTabs } from '@/modules/staff/settings-tabs';
import { Pager } from '@/modules/staff/ui';
import { ButtonLink, Card, EmptyState, PageHead, SearchBox, Table } from '@/ui';
import { Bulk, InlineSelect, RowActions, RowCheck, SelectAll } from '@/ui/table-kit';
import { articleBulkAction } from '@/modules/assistant/articles-actions';
import { bulkText } from '@/modules/staff/bulk-i18n';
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
  const b = bulkText(locale);
  const onOff = [{ value: 'on', label: t.on }, { value: 'off', label: t.off }];
  return (
    <>
      <PageHead title={t.title} action={<ButtonLink href={`${base}/new`} variant="accent" size="sm" icon="plus">{t.add}</ButtonLink>} />
      <SettingsTabs locale={locale} admin active="articles" />
      <Card className="min-w-0 !p-0">
        <SearchBox action={base} q={q} placeholder={t.find} clearLabel={sd.search.clear} />
        {total === 0 ? <div className="p-6"><EmptyState title={q ? sd.search.none : t.empty} icon={q ? 'search' : 'document'} /></div> : (
          <Bulk ids={rows.map((x) => x.id)} locale={locale} actions={[
            { key: 'on', label: b.enable, icon: 'check', action: articleBulkAction, extra: { active: 'on' } },
            { key: 'off', label: b.disable, icon: 'close', action: articleBulkAction, extra: { active: 'off' } },
            { key: 'delete', label: b.del, icon: 'trash', action: articleBulkAction, extra: { cmd: 'delete' }, danger: true, confirm: b.confirmDelete },
          ]}>
          <Table head={[<SelectAll key="all" />, t.name, t.active, t.updated, t.by, '']}>
            {rows.map((x) => (
              <tr key={x.id} className="relative cursor-pointer">
                <td className="relative z-10 w-10"><RowCheck id={x.id} label={x.title} /></td>
                <td><Link href={`${base}/${x.id}`} className="text-[15px] text-ink after:absolute after:inset-0 hover:text-primary">{x.title}</Link>{x.audience === 'both' && <span className="ms-2 rounded-full bg-tint px-2 py-0.5 text-xs text-primary">{t.forCustomers}</span>}</td>
                <td className="relative z-10"><InlineSelect action={articleBulkAction} id={x.id} name="active" value={x.active ? 'on' : 'off'} locale={locale} label={t.active}
                  options={onOff} tones={{ on: 'good', off: 'warn' }} /></td>
                <td className="whitespace-nowrap text-muted">{fmtDate(x.updatedAt, locale)}</td>
                <td className="text-body">{x.updatedBy ?? t.system}</td>
                <td className="relative z-10 w-24"><RowActions locale={locale} edit={`${base}/${x.id}`}
                  del={{ action: articleBulkAction, id: x.id, extra: { cmd: 'delete' }, confirm: b.confirmDelete }} /></td>
              </tr>
            ))}
          </Table>
          </Bulk>
        )}
        {total > PAGE_SIZE && <Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={pageHref(base, { q })} />}
      </Card>
    </>
  );
}
