import { RangeFilter, ReportLinks, ReportTable, SyncNotice } from '@/modules/accounting/components';
import { dict } from '@/modules/accounting/i18n';
import { buildReport, reportQuery } from '@/modules/accounting/reports';
import { runSync } from '@/modules/accounting/sync';
import { requireStaff } from '@/modules/staff/session';
import { Alert, Card, PageHead } from '@/ui';

export default async function StatementsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['finance']);
  const t = dict(locale);
  const sync = await runSync();
  const q = reportQuery({ from: sp.from, to: sp.to });
  const [income, balance] = await Promise.all([buildReport('income', q, t, locale), buildReport('balance', q, t, locale)]);

  return (
    <>
      <PageHead label={t.label} title={t.statements.title} sub={t.statements.sub} />
      <SyncNotice sync={sync} t={t} locale={locale} />
      <Card className="mb-6"><RangeFilter q={q} t={t} /></Card>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {([['income', income], ['balance', balance]] as const).map(([view, report]) => report && (
          <Card key={view} title={report.title} label={report.sub} pad={false}
            action={<div className="flex flex-wrap gap-2"><ReportLinks locale={locale} t={t} page="statements" report={view} q={q} extra={{ view }} /></div>}>
            {report.warnings.map((w) => <div key={w} className="px-5 pb-4 sm:px-6"><Alert>{w}</Alert></div>)}
            <ReportTable report={report} locale={locale} />
          </Card>
        ))}
      </div>
    </>
  );
}
