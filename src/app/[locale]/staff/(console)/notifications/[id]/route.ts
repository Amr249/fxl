import { NextResponse } from 'next/server';
import { staffInbox } from '@/modules/notify/staff-inbox';
import { staffPath, type Payload } from '@/modules/notify/templates';
import { consoleStaff } from '@/modules/staff/session';
import { asLocale } from '@/lib/i18n';

// Opening a staff notification: mark it as read (the reader's own only), then go to the page it is about.
export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale: raw, id } = await params;
  const locale = asLocale(raw);
  const to = (path: string) => NextResponse.redirect(new URL(`/${locale}/${path}`, req.url), 303);
  const me = await consoleStaff();
  if (!me) return to('staff/sign-in');
  const nid = Number(id);
  const n = Number.isInteger(nid) && nid > 0 ? await staffInbox.get(me.id, nid) : null;
  if (!n) return to('staff/notifications');
  await staffInbox.markRead(me.id, n.id);
  if (n.type.startsWith('task.')) return to(n.taskId ? `staff/tasks/${n.taskId}` : 'staff/notifications');
  return to(staffPath(n.type, (n.payload ?? {}) as Payload));
}
