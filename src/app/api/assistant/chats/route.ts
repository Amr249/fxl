import { NextResponse } from 'next/server';
import { assistantRepo } from '@/modules/assistant/repo';
import { consoleStaff } from '@/modules/staff/session';

// The employee's own assistant conversations, newest first.
export async function GET() {
  const me = await consoleStaff(); // not the price updater
  if (!me) return NextResponse.json({ error: 'auth' }, { status: 401 });
  return NextResponse.json({ chats: await assistantRepo.chats(me.id) }, { headers: { 'cache-control': 'no-store' } });
}
