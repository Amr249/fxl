import { requestTraining, streamDb } from '@/db';
import { NextResponse } from 'next/server';
import { asLocale } from '@/lib/i18n';
import { answer, SORRY } from '@/modules/agent/loop';
import { agentConfigured } from '@/modules/agent/model';
import { agentRepo, DAILY_LIMIT, MONTHLY_BUDGET, staffLink } from '@/modules/agent/repo';
import { currentCustomer } from '@/modules/auth/session';
import { customerReply } from '@/modules/support/service';
import { logEvent } from '@/modules/agent/events';

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const UUID = /^[0-9a-f-]{36}$/i;


// The customer writes to the agent. The answer is streamed as plain text; the chat id comes back in x-chat-id.
// After a hand-over the message goes to the employee instead (the chat's support ticket) and the reply is JSON.
export async function POST(req: Request) {
  const me = await currentCustomer();
  if (!me) return fail('auth', 401);
  const body = (await req.json().catch(() => null)) as { chatId?: unknown; message?: unknown; locale?: unknown } | null;
  const message = typeof body?.message === 'string' ? body.message.trim().slice(0, 4000) : '';
  const locale = asLocale(body?.locale);
  if (!message) return fail('invalid', 400);
  const chatId = typeof body?.chatId === 'string' && UUID.test(body.chatId) ? body.chatId : null;
  let chat = chatId ? await agentRepo.chat(me.id, chatId) : null;
  if (chatId && !chat) return fail('invalid', 400);

  if (chat?.status === 'human' && chat.ticketId) {
    const r = await customerReply(me, { ticketId: chat.ticketId, body: message, files: [] });
    if (!r.ok) return fail(r.code === 'closed' ? 'closed' : 'invalid', 400);
    return NextResponse.json({ ok: true, human: true });
  }
  if (!agentConfigured()) return fail('config', 503);
  if ((await agentRepo.askedToday(me.id)) >= DAILY_LIMIT) return fail('limit', 429);
  if ((await agentRepo.spentThisMonth()) >= MONTHLY_BUDGET) return fail('budget', 503);

  chat ??= await agentRepo.create(me.id, message.replace(/\s+/g, ' ').slice(0, 60));
  const ctx = { customer: { id: me.id, fullName: me.fullName, accountCode: me.accountCode }, chat, locale, staffLink: staffLink(req, chat.id) };
  const enc = new TextEncoder();
  const training = await requestTraining(); // the stream runs after the request has ended: no cookies() there
  const stream = new ReadableStream<Uint8Array>({
    start: (controller) => streamDb(training, async () => {
      try {
        await answer(ctx, message, (t) => controller.enqueue(enc.encode(t)), req.signal);
      } catch (e) {
        const why = e instanceof Error ? `${e.name}: ${e.message}` : 'failed';
        console.error('[agent] answer', why);
        await logEvent({ kind: 'error', chatId: chat.id, note: why });
        if (!req.signal.aborted) controller.enqueue(enc.encode(SORRY[locale as keyof typeof SORRY] ?? SORRY.ar));
      }
      try { controller.close(); } catch { /* the customer left */ }
    }),
  });
  return new Response(stream, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-chat-id': chat.id, 'x-content-type-options': 'nosniff' } });
}
