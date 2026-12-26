import { NextResponse } from 'next/server';
import { DAILY_LIMIT, assistantRepo } from '@/modules/assistant/repo';
import { answersLeft } from '@/modules/assistant/usage';
import { consoleStaff } from '@/modules/staff/session';

// How many answers the employee has left today: { usage: { left, total } | null }.
export async function GET() {
  const me = await consoleStaff(); // not the price updater
  if (!me) return NextResponse.json({ error: 'auth' }, { status: 401 });
  const asked = await assistantRepo.askedToday(me.id);
  return NextResponse.json({ usage: answersLeft(asked, DAILY_LIMIT) }, { headers: { 'cache-control': 'no-store' } });
}
