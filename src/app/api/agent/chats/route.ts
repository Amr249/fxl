import { NextResponse } from 'next/server';
import { agentRepo } from '@/modules/agent/repo';
import { currentCustomer } from '@/modules/auth/session';

/** The customer's conversations with the agent, newest first. */
export async function GET() {
  const me = await currentCustomer();
  if (!me) return NextResponse.json({ error: 'auth' }, { status: 401 });
  return NextResponse.json({ chats: await agentRepo.chats(me.id) }, { headers: { 'cache-control': 'no-store' } });
}

/** A new, empty conversation: the clip button needs one to attach files to before the first message. */
export async function POST(req: Request) {
  const me = await currentCustomer();
  if (!me) return NextResponse.json({ error: 'auth' }, { status: 401 });
  const b = (await req.json().catch(() => null)) as { title?: unknown } | null;
  const title = typeof b?.title === 'string' && b.title.trim() ? b.title.replace(/\s+/g, ' ').slice(0, 60) : '📎';
  const c = await agentRepo.create(me.id, title);
  return NextResponse.json({ id: c.id });
}
