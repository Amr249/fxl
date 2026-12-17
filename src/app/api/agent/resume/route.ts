import { NextResponse } from 'next/server';
import { agentRepo } from '@/modules/agent/repo';
import { currentCustomer } from '@/modules/auth/session';
import { supportRepo } from '@/modules/support/repo';

/** Back from the employee to the assistant (the support ticket stays as it is). */
export async function POST(req: Request) {
  const me = await currentCustomer();
  if (!me) return NextResponse.json({ error: 'auth' }, { status: 401 });
  const b = (await req.json().catch(() => null)) as { chatId?: unknown } | null;
  const chat = typeof b?.chatId === 'string' && /^[0-9a-f-]{36}$/i.test(b.chatId) ? await agentRepo.chat(me.id, b.chatId) : null;
  if (!chat) return NextResponse.json({ error: 'invalid' }, { status: 400 });
  // once an employee has taken the conversation it stays with them until the ticket is closed
  if (chat.ticketId) {
    const t = await supportRepo.get(chat.ticketId, me.id);
    const ended = t?.ticket.status === 'closed' || t?.ticket.status === 'resolved';
    const joined = !!t?.ticket.assignedTo || (await supportRepo.messages(chat.ticketId)).some((m) => m.author === 'staff');
    if (t && !ended && joined) return NextResponse.json({ error: 'with_staff' }, { status: 409 });
  }
  await agentRepo.update(chat.id, { status: 'ai' });
  await agentRepo.add(chat.id, 'user', [{ type: 'text', text: '[portal] The customer came back from the employee to you. The employee\'s conversation is in the support ticket; you do not see it.' }], '');
  return NextResponse.json({ ok: true });
}
