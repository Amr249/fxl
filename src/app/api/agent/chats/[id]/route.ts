import { NextResponse } from 'next/server';
import { getDb, schema as s } from '@/db';
import { eq } from 'drizzle-orm';
import { agentRepo } from '@/modules/agent/repo';
import type { Draft } from '@/modules/agent/draft';
import { currentCustomer } from '@/modules/auth/session';
import { supportRepo } from '@/modules/support/repo';

// One conversation as the customer sees it: the visible messages, the buttons under the last answer, and after a
// hand-over the employee's replies (the support ticket's messages).
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentCustomer();
  if (!me) return NextResponse.json({ error: 'auth' }, { status: 401 });
  const { id } = await params;
  const chat = /^[0-9a-f-]{36}$/i.test(id) ? await agentRepo.chat(me.id, id) : null;
  if (!chat) return NextResponse.json({ error: 'invalid' }, { status: 404 });
  const history = await agentRepo.history(chat.id);
  const messages = history.filter((m) => m.text.trim()).map((m) => ({ role: m.role === 'blocked' ? 'user' : m.role === 'guard' ? 'assistant' : m.role, text: m.text, at: m.createdAt }));
  let staff: { author: string; name: string | null; body: string; at: Date; file: { id: string; name: string } | null }[] = [];
  let ticketNo: string | null = null;
  let staffJoined = false; // an employee took the conversation: the assistant is out of it until the ticket is closed
  if (chat.ticketId) {
    const t = await supportRepo.get(chat.ticketId, me.id);
    ticketNo = t?.ticket.ticketNo ?? null;
    const ended = t?.ticket.status === 'closed' || t?.ticket.status === 'resolved';
    // the first message is the agent's summary for the employee: the customer sees what came after it
    staff = t ? (await supportRepo.messages(chat.ticketId)).slice(1).map((m) => ({ author: m.author, name: m.staffName, body: m.body, at: m.createdAt, file: m.file?.id ? { id: m.file.id, name: m.file.name } : null })) : [];
    staffJoined = !ended && (!!t?.ticket.assignedTo || staff.some((m) => m.author === 'staff'));
  }
  let orderNo: string | null = null;
  if (chat.orderId) {
    const db = await getDb();
    orderNo = (await db.select({ no: s.orders.orderNo }).from(s.orders).where(eq(s.orders.id, chat.orderId)).limit(1))[0]?.no ?? null;
  }
  return NextResponse.json({
    chat: { id: chat.id, title: chat.title, status: chat.status, ui: chat.ui, orderId: chat.orderId, orderNo, ticketNo, staffJoined,
      // files already added to the request, per kind (a tick on the upload button)
      uploaded: Object.fromEntries(Object.entries((chat.draft as Draft | null)?.files ?? {}).map(([k, v]) => [k, (v ?? []).length])) },
    messages, staff,
  }, { headers: { 'cache-control': 'no-store' } });
}
