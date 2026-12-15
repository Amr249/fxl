import { pageHref, pageNo, pageSlice, PAGE_SIZE } from '@/lib/paging';
import { searchQ, searchRows } from '@/lib/search';
import { CategoryAddForm, CategoryEditForm } from '@/modules/finance/forms';
import { dict } from '@/modules/finance/i18n';
import { financeRepo } from '@/modules/finance/repo';
import { ensureDefaultCategories } from '@/modules/finance/service';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Card, EmptyState, PageHead, SearchBox } from '@/ui';

/** Accountant: categories of revenues and expenses, each optionally linked to an account of the chart. */
export default async function FinanceCategoriesPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; page?: string; rp?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['finance']);
  const t = dict(locale);
  await ensureDefaultCategories();
  const [every, accounts] = await Promise.all([financeRepo.categories(), financeRepo.chartAccounts()]);
  // one search box for both lists: the category's names and the account it is linked to
  const q = searchQ(sp.q);
  const sd = staffDict(locale);
  const rows = searchRows(every, q, (r) => [r.nameAr, r.nameEn, r.accountCode, r.accountAr, r.accountEn]);
  const base = `/${locale}/staff/finance/categories`;
  // each list has its own page number in the address, and its links keep the page of the other list
  const groups = ([{ kind: 'expense', title: t.categories.expenses, key: 'page' }, { kind: 'revenue', title: t.categories.revenues, key: 'rp' }] as const).map((g) => {
    const pg = pageSlice(rows.filter((r) => r.kind === g.kind), pageNo(sp[g.key]));
    return { ...g, pg };
  });
  const other = (key: 'page' | 'rp') => { const o = groups.find((g) => g.key !== key)!; return { q, [o.key]: o.pg.page > 1 ? o.pg.page : undefined }; };

  return (
    <>
      <PageHead label={t.label} title={t.categories.title} sub={t.categories.sub} back={{ href: `/${locale}/staff/finance/entries`, label: t.entries.title }} />
      <Card title={t.categories.addTitle} className="mb-6">
        <CategoryAddForm locale={locale} accounts={accounts} />
      </Card>
      {every.length > 0 && <SearchBox action={base} q={q} placeholder={t.categories.search} clearLabel={sd.search.clear} className="mb-6 rounded-xs bg-white p-5 sm:p-6" />}
      {groups.map((g) => {
        const list = g.pg.rows;
        return (
          <Card key={g.kind} title={g.title} className="mb-6">
            {!list.length ? (q ? <EmptyState icon="search" title={sd.search.none} /> : <EmptyState icon="document" title={t.categories.empty} />) : (
              <div className="flex flex-col gap-3">
                {list.map((c) => <CategoryEditForm key={`${c.id}-${c.active}-${c.accountId}`} locale={locale} accounts={accounts} category={c} />)}
              </div>
            )}
            <div className="-mx-5 -mb-5 mt-5 sm:-mx-6 sm:-mb-6"><Pager d={sd} page={g.pg.page} total={g.pg.total} size={PAGE_SIZE} href={pageHref(base, other(g.key), g.key)} /></div>
          </Card>
        );
      })}
    </>
  );
}
