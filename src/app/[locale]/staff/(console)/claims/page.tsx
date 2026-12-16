import { redirect } from 'next/navigation';
import { fill } from '@/lib/i18n';
import { lastPage, PAGE_SIZE, pageHref, pageNo } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { ClaimList } from '@/modules/claims/components';
import { claimBulkReviewAction } from '@/modules/claims/staff-actions';
import { dict } from '@/modules/claims/i18n';
import { claimsRepo } from '@/modules/claims/repo';
import { CLAIM_STATUSES } from '@/modules/claims/schema';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { ButtonLink, Card, EmptyState, PageHead, SearchBox, TabLinks } from '@/ui';

type SP = { q?: string; status?: string; page?: string };

export default async function StaffClaimsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<SP> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['ops', 'support', 'finance']);
  const t = dict(locale);
  const s = t.staff;
  // '' = open (default), 'all' = everything, or one status
  const status = sp.status === 'all' ? 'all' : (CLAIM_STATUSES as readonly string[]).includes(sp.status ?? '') ? sp.status! : '';
  const q = searchQ(sp.q);
  const sd = staffDict(locale);
  const page = pageNo(sp.page);
  const [{ rows, total }, counts] = await Promise.all([
    claimsRepo.staffList({ status: status === 'all' ? undefined : status || 'open', q, page }),
    claimsRepo.staffCounts(),
  ]);

  const base = `/${locale}/staff/claims`;
  const pageLink = pageHref(base, { q, status });
  // a page past the end (the list shrank, or a typed number) goes to the last page
  if (!rows.length && total > 0 && page > 1) redirect(pageLink(lastPage(total)));
  const href = (st: string) => {
    const qs = new URLSearchParams(Object.entries({ q, status: st }).filter(([, x]) => x) as [string, string][]).toString();
    return qs ? `${base}?${qs}` : base;
  };
  const openCount = (counts.submitted ?? 0) + (counts.under_review ?? 0) + (counts.approved ?? 0);
  const allCount = Object.values(counts).reduce((a, n) => a + n, 0);

  return (
    <>
      <PageHead title={s.title} action={<ButtonLink href={`/${locale}/staff/claims/new`} variant="accent" icon="plus">{t.newClaim}</ButtonLink>} />
      <div className="mb-4">
        <TabLinks tabs={[
          { href: href(''), label: s.openStatuses, active: status === '', count: openCount },
          ...CLAIM_STATUSES.map((x) => ({ href: href(x), label: t.status[x], active: status === x, count: counts[x] ?? 0 })),
          { href: href('all'), label: s.allStatuses, active: status === 'all', count: allCount },
        ]} />
      </div>
      <Card>
        <SearchBox action={base} q={q} placeholder={s.search} clearLabel={sd.search.clear} keep={{ status }} className="mb-5" />
        {rows.length ? <ClaimList rows={rows} t={t} locale={locale} base={base} staff
          bulk={[{ key: 'review', label: t.status.under_review, icon: 'eye', action: claimBulkReviewAction }]} /> : q ? <EmptyState icon="search" title={sd.search.none} sub={sd.search.noneSub} /> : <EmptyState icon="warning" title={t.empty} />}
        <p className="mt-4 text-xs text-muted">{fill(s.count, { n: total })}</p>
        <div className="-mx-5 mt-5 -mb-5 sm:-mx-6 sm:-mb-6"><Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={pageLink} /></div>
      </Card>
    </>
  );
}
