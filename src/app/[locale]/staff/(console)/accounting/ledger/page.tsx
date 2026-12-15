import { pageHref, pageNo, pageSlice, PAGE_SIZE } from '@/lib/paging';
import { RangeFilter, ReportLinks, ReportTable, SyncNotice } from '@/modules/accounting/components';
import { dict } from '@/modules/accounting/i18n';
import { accountingRepo } from '@/modules/accounting/repo';
import { buildReport, reportQuery, type Report } from '@/modules/accounting/reports';
import { accountName } from '@/modules/accounting/shared';
import { runSync } from '@/modules/accounting/sync';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Alert, Card, EmptyState, Input, PageHead, SearchInput, Select } from '@/ui';

export default async function LedgerPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ from?: string; to?: string; account?: string; customer?: string; q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['finance']);
  const t = dict(locale);
  const sync = await runSync();
  const q = reportQuery(sp);
  const [accounts, report] = await Promise.all([accountingRepo.accounts(), buildReport('ledger', q, t, locale)]);
  // The report is: opening balance, one row a line (each with its running balance), totals and closing balance.
  // A page shows 20 lines. From page 2 on, the first row is the balance carried from the last line of the page before;
  // the last row always carries the totals and the closing balance of the whole period.
  const lines = report ? report.rows.slice(1, -1) : [];
  const pg = pageSlice(lines, pageNo(sp.page));
  // While searching, the lines shown are not consecutive, so nothing is "brought forward": the first row stays the
  // opening balance of the period, and each line shows the balance it had in the full ledger.
  const carried = q.q ? undefined : pg.before.at(-1);
  const sd = staffDict(locale);
  const shown: Report | null = report && report.rows.length > 2 ? {
    ...report,
    rows: [
      carried ? { kind: 'section', cells: [pg.rows[0]?.cells[0] ?? null, null, t.ledger.forward, null, null, null, carried.cells[6]] } : report.rows[0],
      ...pg.rows,
      report.rows[report.rows.length - 1],
    ],
  } : report;
  const href = pageHref(`/${locale}/staff/accounting/ledger`, { from: q.from, to: q.to, account: q.account, customer: q.customer, q: q.q });

  return (
    <>
      <PageHead label={t.label} title={t.ledger.title} sub={t.ledger.sub} action={report ? <ReportLinks locale={locale} t={t} page="ledger" report="ledger" q={q} /> : undefined} />
      <SyncNotice sync={sync} t={t} locale={locale} />
      <Card className="mb-6">
        <RangeFilter q={q} t={t}>
          <SearchInput q={q.q} placeholder={t.ledger.search} clearLabel={sd.search.clear} className="[&>input]:h-10 [&>input]:text-sm w-full sm:w-72" />
          <label className="flex w-full flex-col gap-1 text-xs text-muted sm:w-72">{t.ledger.account}
            <Select name="account" defaultValue={q.account ?? ''} className="h-10 text-sm">
              <option value="">{t.journal.pickAccount}</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} · {accountName(a, locale)}</option>)}
            </Select>
          </label>
          <label className="flex w-full flex-col gap-1 text-xs text-muted sm:w-56">{t.ledger.customerFilter}
            <Input name="customer" dir="ltr" defaultValue={q.customer} maxLength={40} className="h-10 text-sm" />
          </label>
        </RangeFilter>
      </Card>
      {report && shown ? (
        <Card title={report.title} label={report.sub} pad={false}>
          {report.warnings.map((w) => <div key={w} className="px-5 pb-4 sm:px-6"><Alert tone="warning">{w}</Alert></div>)}
          <ReportTable report={shown} locale={locale} />
          {report.rows.length <= 2 && <p className="px-5 py-4 text-sm text-muted sm:px-6">{q.q ? sd.search.none : t.ledger.empty}</p>}
          <Pager d={sd} page={pg.page} total={pg.total} size={PAGE_SIZE} href={href} />
        </Card>
      ) : <Card><EmptyState icon="document" title={t.ledger.pickAccount} /></Card>}
    </>
  );
}
