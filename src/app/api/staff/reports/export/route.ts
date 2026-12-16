import { workbook } from '@/modules/reports/excel';
import { dict } from '@/modules/reports/i18n';
import { periodLabel, reportSections } from '@/modules/reports/sections';
import { financeReport, isReportKind, parseAnchor } from '@/modules/reports/service';
import { currentStaff } from '@/modules/staff/session';
import { asLocale } from '@/lib/i18n';

// A financial report as an Excel file: /api/staff/reports/export?kind=weekly&day=2026-12-10&locale=ar
// The accountant and management only.
export async function GET(req: Request) {
  const me = await currentStaff();
  if (!me) return new Response('Unauthorized', { status: 401 });
  if (me.role !== 'finance' && me.role !== 'admin') return new Response('Forbidden', { status: 403 });

  const q = new URL(req.url).searchParams;
  const kindParam = q.get('kind');
  const kind = isReportKind(kindParam) ? kindParam : 'daily';
  const locale = asLocale(q.get('locale'));
  const d = dict(locale);
  const r = await financeReport(kind, parseAnchor(q.get('day')));
  const rtl = locale === 'ar';

  const sections = reportSections(r, locale);
  const [summary, ...rest] = sections;
  const xml = workbook([
    {
      name: summary.title, rtl,
      rows: [
        [d.reportOf[kind], periodLabel(r, locale)],
        [d.period, r.from === r.to ? r.from : `${r.from} – ${r.to}`],
        ...(r.missingRates.length ? [[d.missingTitle, r.missingRates.join(', ')]] : []),
        [],
        summary.cols.map((c) => c.label),
        ...summary.rows,
      ],
    },
    ...rest.map((s) => ({ name: s.title, rtl, rows: [s.cols.map((c) => c.label), ...s.rows] })),
  ]);

  return new Response(xml, {
    headers: {
      'content-type': 'application/vnd.ms-excel; charset=utf-8',
      'content-disposition': `attachment; filename="fxl-report-${kind}-${r.from}.xls"`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}
