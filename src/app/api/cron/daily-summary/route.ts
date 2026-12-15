import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { sendDailySummary } from '@/modules/admin/digest';
import { ksaDay } from '@/modules/crm/dates';
import { remindDates } from '@/modules/notify/staff-bell';
import { remindDueTasks } from '@/modules/notify/staff-inbox';

// Queues the owner's daily summary for every active admin (modules/admin/digest.ts); the outbox job delivers it.
// Production: the Worker's scheduled run calls this once a day at 05:00 UTC (08:00 in Saudi Arabia) with
// `Authorization: Bearer ${CRON_SECRET}` (src/worker.ts). Running it again the same day is safe: an admin who
// already has today's summary is skipped.
// Development: allowed without the secret when CRON_SECRET is not set.
export const dynamic = 'force-dynamic';

function authorised(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return process.env.NODE_ENV !== 'production';
  const got = req.headers.get('authorization') ?? '';
  const want = `Bearer ${secret}`;
  const a = Buffer.from(got), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function run(req: Request) {
  if (!authorised(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const r = await sendDailySummary();
  // staff bell (in-app only): "due tomorrow" and "became overdue" task reminders; safe to repeat, never written twice
  const taskReminders = await remindDueTasks().catch((e) => { console.error('[task reminders]', e); return -1; });
  // the same bell: invoices past their due date, containers past their preparation deadline
  const dateReminders = await remindDates(ksaDay(new Date())).catch((e) => { console.error('[date reminders]', e); return -1; });
  return NextResponse.json({ ok: true, day: r.day, queued: r.queued, taskReminders, dateReminders });
}

export const GET = run;
export const POST = run;
