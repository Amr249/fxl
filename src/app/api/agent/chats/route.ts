import { NextResponse } from 'next/server';
import { agentRepo } from '@/modules/agent/repo';
import { currentCustomer } from '@/modules/auth/session';

/** The customer's conversations with the agent, newest first. */
export async function GET() {
  const me = await currentCustomer();
  if (!me) return NextResponse.json({ error: 'auth' }, { status: 401 });
  return NextResponse.json({ chats: await agentRepo.chats(me.id) }, { headers: { 'cache-control': 'no-store' } });
}
