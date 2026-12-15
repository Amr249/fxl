import { pageHref, pageNo, pageSlice, PAGE_SIZE } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { RangeFilter, ReportLinks, ReportTable, SyncNotice } from '@/modules/accounting/components';
import { dict } from '@/modules/accounting/i18n';
import { buildReport, reportQuery } from '@/modules/accounting/reports';
import { runSync } from '@/modules/accounting/sync';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Alert, Card, EmptyState, PageHead, SearchInput } from '@/ui';

export default async function TrialBalancePage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ from?: string; to?: string; q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['finance']);
  const t = dict(locale);
  const sync = await runSync();
  const q = reportQuery({ from: sp.from, to: sp.to, q: searchQ(sp.q) });
  const report = (await buildReport('trial', q, t, locale))!;
  const sd = staffDict(locale);
  // with a search the rows are the matching accounts only; the totals row and the balance check are of every account
  const none = report.rows.length <= 1;
  const empty = none && !q.q;
  // one row an account, then the totals of every account: the totals row is shown under each page
  const pg = pageSlice(report.rows.slice(0, -1), pageNo(sp.page));
  const shown = { ...report, rows: [...pg.rows, report.rows[report.rows.length - 1]] };

  return (
    <>
      <PageHead label={t.label} title={t.trial.title} sub={t.trial.sub} action={<ReportLinks locale={locale} t={t} page="trial-balance" report="trial" q={q} />} />
      <SyncNotice sync={sync} t={t} locale={locale} />
      <Card className="mb-6">
        <RangeFilter q={q} t={t}>
          <SearchInput q={q.q} placeholder={t.trial.search} clearLabel={sd.search.clear} className="[&>input]:h-10 [&>input]:text-sm w-full sm:w-72" />
        </RangeFilter>
      </Card>
      <Card label={report.sub} pad={false}>
        {!empty && <div className="px-5 pb-4 sm:px-6">{report.warnings.length ? report.warnings.map((w) => <Alert key={w}>{w}</Alert>) : <Alert tone="success">{t.trial.balanced}</Alert>}</div>}
        {empty ? <div className="p-5 sm:p-6"><EmptyState icon="document" title={t.trial.empty} /></div> : <ReportTable report={shown} locale={locale} />}
        {none && q.q && <p className="px-5 py-4 text-sm text-muted sm:px-6">{sd.search.none}</p>}
        {!empty && <Pager d={sd} page={pg.page} total={pg.total} size={PAGE_SIZE} href={pageHref(`/${locale}/staff/accounting/trial-balance`, { from: sp.from && q.from, to: sp.to && q.to, q: q.q })} />}
      </Card>
    </>
  );
}
