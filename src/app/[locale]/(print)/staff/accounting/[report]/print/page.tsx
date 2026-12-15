import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ReportSheet } from '@/modules/accounting/components';
import { dict } from '@/modules/accounting/i18n';
import { buildReport, reportQuery, type ReportKind } from '@/modules/accounting/reports';
import { PrintNow } from '@/modules/labels/components';
import { requireStaff } from '@/modules/staff/session';

// Ledger, trial balance and financial statements on A4, outside the console shell. Print to PDF from the browser.
export const metadata: Metadata = { title: 'Accounting report' };

export default async function ReportPrintPage({ params, searchParams }: {
  params: Promise<{ locale: string; report: string }>; searchParams: Promise<{ from?: string; to?: string; account?: string; customer?: string; q?: string; view?: string }>;
}) {
  const { locale, report: page } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['finance']);
  const t = dict(locale);
  const q = reportQuery(sp);
  const kinds: ReportKind[] | null = page === 'ledger' ? ['ledger'] : page === 'trial-balance' ? ['trial'] : page === 'statements' ? (sp.view === 'income' ? ['income'] : sp.view === 'balance' ? ['balance'] : ['income', 'balance']) : null;
  if (!kinds) notFound();
  const reports = (await Promise.all(kinds.map((k) => buildReport(k, q, t, locale)))).filter((r) => r !== null);
  if (!reports.length) notFound();

  return (
    <div className="min-h-dvh bg-bg py-8 print:bg-white print:py-0">
      <style>{'@page { size: A4; margin: 12mm; } @media print { html, body { background: #fff !important; } }'}</style>
      <div className="mx-auto mb-4 flex max-w-[210mm] justify-end px-4 print:hidden"><PrintNow label={t.print} /></div>
      <div className="flex flex-col gap-8 print:gap-0">
        {reports.map((r, i) => <div key={r.title} className={i ? 'print:break-before-page' : ''}><ReportSheet report={r} locale={locale} t={t} /></div>)}
      </div>
    </div>
  );
}
