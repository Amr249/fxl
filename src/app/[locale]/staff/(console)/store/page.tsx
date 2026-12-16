import Link from '@/ui/link';
import { redirect } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { searchQ } from '@/lib/search';
import { lastPage, PAGE_SIZE, pageHref, pageNo } from '@/lib/paging';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { storeAdminDict, storeText } from '@/modules/store/admin-i18n';
import { storeAdminRepo } from '@/modules/store/admin-repo';
import { Thumb } from '@/modules/store/admin-ui';
import { ButtonLink, Card, EmptyState, PageHead, SearchBox, Select, Table } from '@/ui';
import { Bulk, InlineSelect, RowActions, RowCheck, SelectAll } from '@/ui/table-kit';
import { productBulkAction } from '@/modules/store/admin-actions';
import { bulkText } from '@/modules/staff/bulk-i18n';

export default async function StaffStorePage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; category?: string; show?: string; page?: string }> }) {
  const { locale } = await params;
  await requireStaff(locale, ['admin']);
  const t = storeAdminDict(locale);
  const q = await searchParams;
  const base = `/${locale}/staff/store`;
  const find = searchQ(q.q);
  const sd = staffDict(locale);
  const categories = await storeAdminRepo.categories();
  const categoryId = categories.find((c) => c.cat.id === q.category)?.cat.id;
  const show = q.show === 'visible' || q.show === 'hidden' ? q.show : '';
  const page = pageNo(q.page);
  const [{ rows, total }, counts] = await Promise.all([
    storeAdminRepo.products({ q: find, categoryId, hidden: show ? show === 'hidden' : undefined, page, size: PAGE_SIZE }),
    storeAdminRepo.requestCounts(),
  ]);
  const href = pageHref(base, { q: find, category: categoryId, show });
  // a page past the end (the list shrank, or a typed number) goes to the last page
  if (!rows.length && total > 0 && page > 1) redirect(href(lastPage(total)));
  const fresh = counts.new ?? 0;
  const b = bulkText(locale);
  return (
    <>
      <PageHead title={t.title} sub={t.sub} action={
        <>
          <ButtonLink href={`${base}/requests`} variant="white" size="sm" icon="quote">
            {t.quoteRequests}{fresh > 0 && <span className="rounded-xs bg-accent px-1.5 text-xs text-white">{fresh}</span>}
          </ButtonLink>
          <ButtonLink href={`${base}/categories`} variant="white" size="sm" icon="filter">{t.manageCategories}</ButtonLink>
          {categories.length > 0 && <ButtonLink href={`${base}/new`} variant="accent" size="sm" icon="plus">{t.addProduct}</ButtonLink>}
        </>
      } />
      <div className="flex flex-col gap-5">
        <Card pad={false}>
          <SearchBox action={base} q={find} placeholder={t.find.products} clearLabel={sd.search.clear}>
            <span className="sm:w-64"><Select name="category" aria-label={t.filter.category} defaultValue={categoryId ?? ''}>
              <option value="">{t.filter.allCategories}</option>
              {categories.map((c) => <option key={c.cat.id} value={c.cat.id}>{storeText(c.cat.name, locale)} ({c.products})</option>)}
            </Select></span>
            <span className="sm:w-40"><Select name="show" aria-label={t.filter.visibility} defaultValue={show}>
              <option value="">{t.filter.visibility}: {t.filter.all}</option>
              <option value="visible">{t.filter.visible}</option>
              <option value="hidden">{t.filter.hidden}</option>
            </Select></span>
          </SearchBox>
          {rows.length === 0 && find ? <div className="p-5 sm:p-6"><EmptyState icon="search" title={sd.search.none} /></div> : rows.length === 0 ? (
            <div className="p-5 sm:p-6">
              <EmptyState title={t.empty} sub={categories.length ? t.emptySub : t.needCategory}
                action={<ButtonLink href={categories.length ? `${base}/new` : `${base}/categories`} variant="outline" size="sm" icon="plus">{categories.length ? t.addProduct : t.manageCategories}</ButtonLink>} />
            </div>
          ) : (
            <Bulk ids={rows.map((r) => r.product.id)} locale={locale} actions={[
              { key: 'show', label: b.show, icon: 'eye', action: productBulkAction, extra: { cmd: 'show' } },
              { key: 'hide', label: b.hide, icon: 'eye-off', action: productBulkAction, extra: { cmd: 'hide' } },
              { key: 'delete', label: b.del, icon: 'trash', action: productBulkAction, extra: { cmd: 'delete' }, danger: true, confirm: b.confirmDelete },
            ]}>
            <Table head={[<SelectAll key="all" />, t.cols.product, t.cols.category, t.cols.brandModel, t.cols.state, t.cols.updated, '']}>
              {rows.map(({ product: p, category }) => (
                <tr key={p.id}>
                  <td className="w-10"><RowCheck id={p.id} label={storeText(p.name, locale)} /></td>
                  <td>
                    <Link href={`${base}/${p.id}`} className="flex min-w-56 items-center gap-3 text-ink hover:text-primary">
                      <Thumb src={p.images[0]} label={t.noImage} />
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span>{storeText(p.name, locale)}</span>
                        <span className="text-xs text-muted" dir="ltr">{p.slug}</span>
                      </span>
                    </Link>
                  </td>
                  <td className="whitespace-nowrap text-body">{storeText(category, locale)}</td>
                  <td className="whitespace-nowrap text-body" dir="ltr">{[p.brand, p.model].filter(Boolean).join(' · ') || '—'}</td>
                  <td>
                    <InlineSelect action={productBulkAction} id={p.id} name="hidden" value={p.hidden ? 'hidden' : 'visible'} locale={locale} label={t.cols.state}
                      options={[{ value: 'visible', label: t.visible }, { value: 'hidden', label: t.hidden }]} tones={{ visible: 'good', hidden: 'warn' }} />
                  </td>
                  <td className="whitespace-nowrap text-muted">{fmtDate(p.updatedAt, locale)}</td>
                  <td><RowActions locale={locale} view={`https://flexlogistics.pro/${locale === 'ar' ? '' : `${locale}/`}products?p=${p.slug}`} edit={`${base}/${p.id}`}
                    del={{ action: productBulkAction, id: p.id, extra: { cmd: 'delete' }, confirm: b.confirmDelete }} /></td>
                </tr>
              ))}
            </Table>
            </Bulk>
          )}
          <Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={href} />
        </Card>
      </div>
    </>
  );
}
