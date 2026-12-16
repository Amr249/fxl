import { searchQ, searchRows } from '@/lib/search';
import { PAGE_SIZE, pageHref, pageNo, pageSlice } from '@/lib/paging';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { storeAdminDict, storeText } from '@/modules/store/admin-i18n';
import { storeAdminRepo } from '@/modules/store/admin-repo';
import { ButtonLink, Card, EmptyState, PageHead, SearchBox, Table } from '@/ui';
import { Bulk, InlineSelect, RowActions, RowCheck, SelectAll } from '@/ui/table-kit';
import { categoryBulkAction } from '@/modules/store/admin-actions';
import { bulkText } from '@/modules/staff/bulk-i18n';
import Link from '@/ui/link';

export default async function StaffStoreCategoriesPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; page?: string }> }) {
  const { locale } = await params;
  await requireStaff(locale, ['admin']);
  const t = storeAdminDict(locale);
  const c = t.categories;
  const store = `/${locale}/staff/store`;
  const base = `${store}/categories`;
  // the whole list is short and is also the menu order, so it is read once and shown 20 at a time
  const sp = await searchParams;
  const q = searchQ(sp.q);
  const sd = staffDict(locale);
  const b = bulkText(locale);
  const { rows, total, page } = pageSlice(searchRows(await storeAdminRepo.categories(), q, ({ cat }) => [cat.name.ar, cat.name.en, cat.name.zh, cat.slug]), pageNo(sp.page));
  return (
    <>
      <PageHead title={c.title} back={{ href: store, label: t.back }} action={<ButtonLink href={`${base}/new`} variant="accent" size="sm" icon="plus">{c.add}</ButtonLink>} />
      <Card className="min-w-0 !p-0">
        <SearchBox action={base} q={q} placeholder={t.find.categories} clearLabel={sd.search.clear} />
        {total === 0 ? <div className="p-6"><EmptyState title={q ? sd.search.none : c.empty} icon={q ? 'search' : 'package'} /></div> : (
          <Bulk ids={rows.map((r) => r.cat.id)} locale={locale} actions={[
            { key: 'show', label: b.show, icon: 'eye', action: categoryBulkAction, extra: { cmd: 'show' } },
            { key: 'hide', label: b.hide, icon: 'eye-off', action: categoryBulkAction, extra: { cmd: 'hide' } },
            { key: 'delete', label: b.del, icon: 'trash', action: categoryBulkAction, extra: { cmd: 'delete' }, danger: true, confirm: b.confirmDelete },
          ]}>
          <Table head={[<SelectAll key="all" />, c.sort, c.category, c.otherNames, c.count, t.cols.state, '']} className="[&_td]:!py-2 max-md:[&_td]:!px-2.5 max-md:[&_th]:!px-2.5 max-md:[&_tr>*:nth-child(4)]:hidden">
            {rows.map(({ cat, products }) => (
              <tr key={cat.id} className="relative cursor-pointer">
                <td className="relative z-10 w-10"><RowCheck id={cat.id} label={storeText(cat.name, locale)} /></td>
                <td className="w-20 text-muted tabular-nums">{cat.sort}</td>
                <td className="md:whitespace-nowrap">
                  <Link href={`${base}/${cat.id}`} className="text-[15px] text-ink after:absolute after:inset-0 hover:text-primary">{storeText(cat.name, locale)}</Link>
                </td>
                <td className="whitespace-nowrap text-body"><bdi>{[locale !== 'ar' ? cat.name.ar : cat.name.en, cat.name.zh].filter(Boolean).join(' · ') || '—'}</bdi></td>
                <td>
                  {/* above the row link: opens this category's products */}
                  {products > 0
                    ? <Link href={`${store}?category=${cat.id}`} className="relative z-10 inline-grid h-8 min-w-10 place-items-center rounded-xs bg-bg px-2 text-primary tabular-nums hover:bg-tint">{products}</Link>
                    : <span className="inline-grid h-8 min-w-10 place-items-center px-2 text-muted">0</span>}
                </td>
                <td className="relative z-10">
                  <InlineSelect action={categoryBulkAction} id={cat.id} name="hidden" value={cat.hidden ? 'hidden' : 'visible'} locale={locale} label={t.cols.state}
                    options={[{ value: 'visible', label: t.visible }, { value: 'hidden', label: t.hidden }]} tones={{ visible: 'good', hidden: 'warn' }} />
                </td>
                <td className="relative z-10 w-28"><RowActions locale={locale} view={`${store}?category=${cat.id}`} edit={`${base}/${cat.id}`}
                  del={{ action: categoryBulkAction, id: cat.id, extra: { cmd: 'delete' }, confirm: b.confirmDelete }} /></td>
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
