import { NextResponse } from 'next/server';
import { dict } from '@/modules/accounting/i18n';
import { buildReport, REPORT_KINDS, reportCsv, reportQuery, type ReportKind } from '@/modules/accounting/reports';
import { currentStaff } from '@/modules/staff/session';
import { asLocale } from '@/lib/i18n';

// CSV download of the ledger, the trial balance, the income statement or the balance sheet. Accountant and management only.
export async function GET(req: Request) {
  const me = await currentStaff();
  if (!me) return NextResponse.json({ error: 'auth' }, { status: 401 });
  if (me.role !== 'admin' && me.role !== 'finance') return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const sp = new URL(req.url).searchParams;
  const kind = sp.get('report') as ReportKind;
  if (!REPORT_KINDS.includes(kind)) return NextResponse.json({ error: 'invalid' }, { status: 400 });
  const locale = asLocale(sp.get('locale'));
  const q = reportQuery({ from: sp.get('from') ?? undefined, to: sp.get('to') ?? undefined, account: sp.get('account') ?? undefined, customer: sp.get('customer') ?? undefined, q: sp.get('q') ?? undefined });
  const report = await buildReport(kind, q, dict(locale), locale);
  if (!report) return NextResponse.json({ error: 'invalid' }, { status: 400 });
  return new NextResponse(reportCsv(report), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${kind}-${q.from}-${q.to}.csv"`,
      'cache-control': 'no-store',
    },
  });
}
