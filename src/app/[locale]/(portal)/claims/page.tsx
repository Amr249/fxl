import { redirect } from 'next/navigation';
import { lastPage, PAGE_SIZE, pageHref, pageNo } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { requireCustomer } from '@/modules/auth/session';
import { ClaimList, ClaimRules } from '@/modules/claims/components';
import { dict } from '@/modules/claims/i18n';
import { claimsRepo } from '@/modules/claims/repo';
import { dict as staffDict } from '@/modules/staff/i18n';
import { Pager } from '@/modules/staff/ui';
import { ButtonLink, Card, EmptyState, PageHead, SearchBox, TabLinks } from '@/ui';

const TABS = { open: ['submitted', 'under_review', 'approved'], closed: ['rejected', 'paid'] } as const;
type Tab = keyof typeof TABS;

export default async function ClaimsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ tab?: string; page?: string; q?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = dict(locale);
  const c = await requireCustomer(locale);
  const tab = (Object.keys(TABS) as Tab[]).find((k) => k === sp.tab);
  const page = pageNo(sp.page);
  const q = searchQ(sp.q);
  const sd = staffDict(locale);
  const [{ rows, total }, counts] = await Promise.all([claimsRepo.listForCustomer(c.id, tab ? [...TABS[tab]] : undefined, page, PAGE_SIZE, q), claimsRepo.countsForCustomer(c.id)]);
  const base = `/${locale}/claims`;
  const href = pageHref(base, { tab, q });
  // a page past the end goes to the last page
  if (!rows.length && total > 0 && page > 1) redirect(href(lastPage(total)));

  return (
    <>
      <PageHead title={t.title} action={<ButtonLink href={`${base}/new`} variant="accent" icon="plus">{t.newClaim}</ButtonLink>} />
      <div className="flex flex-col gap-4">
        <TabLinks tabs={[
          { href: base, label: t.tabs.all, active: !tab, count: counts.all },
          { href: `${base}?tab=open`, label: t.tabs.open, active: tab === 'open', count: counts.open },
          { href: `${base}?tab=closed`, label: t.tabs.closed, active: tab === 'closed', count: counts.closed },
        ]} />
        <Card>
          {(total > 0 || q) && <SearchBox action={base} q={q} placeholder={t.search} clearLabel={sd.search.clear} keep={{ tab }} className="mb-5" />}
          {rows.length
            ? <ClaimList rows={rows} t={t} locale={locale} base={base} />
            : q ? <EmptyState icon="search" title={sd.search.none} sub={sd.search.noneSub} /> : <EmptyState icon="warning" title={t.empty} sub={t.emptySub} />}
          <div className="-mx-5 mt-5 -mb-5 sm:-mx-6 sm:-mb-6"><Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={href} /></div>
        </Card>
        <ClaimRules t={t} />
      </div>
    </>
  );
}
