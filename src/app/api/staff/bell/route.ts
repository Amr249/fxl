import { NextResponse } from 'next/server';
import { loadNotifyCtx } from '@/modules/notify/overrides';
import { staffBell, staffInbox } from '@/modules/notify/staff-inbox';
import { describeStaff } from '@/modules/notify/templates';
import { consoleStaff } from '@/modules/staff/session';
import { tasksDict } from '@/modules/tasks/i18n';
import { asLocale } from '@/lib/i18n';

// The open console asks this every 30 seconds (modules/notify/staff-bell-button.tsx): the unread count, and the newest
// unread notification when it is newer than `after`, to show on screen.
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const me = await consoleStaff();
  if (!me) return NextResponse.json({ error: 'auth' }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const locale = asLocale(sp.get('locale'));
  const unread = await staffBell(me.id);
  const n = unread ? await staffInbox.latest(me.id) : null;
  const B = tasksDict(locale).bell;
  const task: Record<string, string> = { 'task.assigned': B.assigned, 'task.comment': B.comment, 'task.due_tomorrow': B.dueTomorrow, 'task.overdue': B.overdue };
  const fresh = n && n.id > (Number(sp.get('after')) || 0);
  const d = fresh && !task[n.type] ? describeStaff(n.type, n.payload, locale, await loadNotifyCtx()) : null;
  return NextResponse.json({ unread, id: n?.id ?? 0, text: fresh ? (d ? `${d.title}: ${d.text}` : task[n.type]) : null, path: d?.path ?? null }, { headers: { 'Cache-Control': 'no-store' } });
}
