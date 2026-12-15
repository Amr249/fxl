import { NextResponse } from 'next/server';
import { assistantRepo } from '@/modules/assistant/repo';
import { consoleStaff } from '@/modules/staff/session';

// One conversation of the employee. Another employee's id answers 404.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await consoleStaff(); // not the price updater
  if (!me) return NextResponse.json({ error: 'auth' }, { status: 401 });
  if (!/^[0-9a-f-]{36}$/i.test(id) || !(await assistantRepo.chat(me.id, id))) return NextResponse.json({ error: 'invalid' }, { status: 404 });
  return NextResponse.json({ messages: await assistantRepo.messages(id) }, { headers: { 'cache-control': 'no-store' } });
}
