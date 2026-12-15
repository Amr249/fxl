import { NextResponse } from 'next/server';
import { DAILY_LIMIT, assistantRepo } from '@/modules/assistant/repo';
import { allowance, answersLeft } from '@/modules/assistant/usage';
import { consoleStaff } from '@/modules/staff/session';

// How many answers the employee has left today: { usage: { left, total } | null }.
export async function GET(req: Request) {
  const me = await consoleStaff(); // not the price updater
  if (!me) return NextResponse.json({ error: 'auth' }, { status: 401 });
  const [a, asked] = await Promise.all([allowance(new URL(req.url).searchParams.has('fresh')), assistantRepo.askedToday(me.id)]);
  return NextResponse.json({ usage: answersLeft(a, asked, DAILY_LIMIT) }, { headers: { 'cache-control': 'no-store' } });
}
