import { NextResponse } from 'next/server';
import { getDb } from '@/db';
import { audit } from '@/modules/notify';
import { consoleStaff } from '@/modules/staff/session';
import { TASK_REPORTS, tasksDict } from '@/modules/tasks/i18n';
import { buildReport, readReportFilter, reportCsv } from '@/modules/tasks/reports';
import { asLocale } from '@/lib/i18n';

// CSV export of a task report with the filters of the page it was opened from. Management only.
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const me = await consoleStaff();
  if (!me) return NextResponse.json({ error: 'auth' }, { status: 401 });
  if (me.role !== 'admin') return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const sp = new URL(req.url).searchParams;
  const r = TASK_REPORTS.find((x) => x === sp.get('r')) ?? 'working';
  const locale = asLocale(sp.get('locale'));
  const f = readReportFilter(sp);
  if (r === 'completed' && !f.days && !f.from) f.days = 7;
  const table = await buildReport(r, f, tasksDict(locale), locale, null);
  await audit(await getDb(), { actorType: 'staff', actorId: me.id, action: 'task_report.export', entity: 'task_report', entityId: r, diff: { ...f, rows: table.rows.length } });
  return new NextResponse(reportCsv(table), {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="tasks-${r}.csv"`, 'cache-control': 'private, no-store' },
  });
}
