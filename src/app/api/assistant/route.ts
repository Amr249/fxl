import { NextResponse } from 'next/server';
import { answer, assistantConfigured, type ChatMessage } from '@/modules/assistant/client';
import { articleTitles } from '@/modules/assistant/articles';
import { MODE_RULES, isMode } from '@/modules/assistant/modes';
import { featureTool, missingFeature } from '@/modules/assistant/capabilities';
import { profileHelp } from '@/modules/assistant/profile-guide';
import { systemPrompt } from '@/modules/assistant/prompt';
import { DAILY_LIMIT, assistantRepo } from '@/modules/assistant/repo';
import { toolsFor } from '@/modules/assistant/tools';
import { stepFrame } from '@/modules/assistant/steps';
import { allowance } from '@/modules/assistant/usage';
import { consoleStaff } from '@/modules/staff/session';
import { asLocale, twoLang } from '@/lib/i18n';

const HISTORY = 12; // messages of the conversation the model is given
const BUSY = { ar: 'المساعد مشغول الآن، حاول بعد قليل.', en: 'The assistant is busy right now, try again shortly.' };
/** The free models stop for the whole company once the account's daily allowance is used; it starts again at 00:00 UTC. */
const USED_UP = { ar: 'انتهى رصيد المساعد المجاني لهذا اليوم. يعود الساعة 3 فجراً بتوقيت السعودية، 8 صباحاً بتوقيت الصين.', en: 'The assistant\'s free daily allowance is used up. It is back at 3 AM Saudi time, 8 AM China time.' };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

// Ask the staff assistant. The answer is streamed as plain text; the chat id comes back in x-chat-id.
export async function POST(req: Request) {
  const me = await consoleStaff(); // not the price updater
  if (!me) return fail('auth', 401);
  const user = { id: me.id, role: me.role, teamLead: me.teamLead, name: me.name };
  const tools = toolsFor(user);
  if (!tools.length) return fail('auth', 401); // a role the assistant does not serve yet
  if (!assistantConfigured()) return fail('config', 503);

  const body = (await req.json().catch(() => null)) as { chatId?: unknown; message?: unknown; locale?: unknown; page?: unknown; controls?: unknown; steps?: unknown; mode?: unknown } | null;
  const message = typeof body?.message === 'string' ? body.message.trim().slice(0, 4000) : '';
  const locale = asLocale(body?.locale);
  tools.push(featureTool(twoLang(locale)));
  // the page they are on, as a path of this console only
  const page = typeof body?.page === 'string' && /^\/staff(\/[\w-]+)*$/.test(body.page) && body.page.length < 120 ? body.page : null;
  // the tool switched on under the message box: its lookups are offered to the model first
  const mode = isMode(body?.mode) ? body.mode : null;
  if (mode) {
    const { first } = MODE_RULES[mode];
    const rank = (n: string) => (first.includes(n) ? first.indexOf(n) : first.length);
    tools.sort((a, b) => rank(a.name) - rank(b.name));
  }
  let chatId = typeof body?.chatId === 'string' && /^[0-9a-f-]{36}$/i.test(body.chatId) ? body.chatId : null;
  if (!message) return fail('invalid', 400);
  if (chatId && !(await assistantRepo.chat(me.id, chatId))) return fail('invalid', 400);
  if ((await assistantRepo.askedToday(me.id)) >= DAILY_LIMIT) return fail('limit', 429);
  if ((await allowance())?.remaining === 0) return fail('quota', 429); // the company's free allowance for today is used up

  chatId ??= await assistantRepo.createChat(me.id, message.replace(/\s+/g, ' ').slice(0, 60));
  await assistantRepo.add(chatId, me.id, 'user', message);
  const guidance = missingFeature(message) ?? profileHelp(message, user.role, twoLang(locale), page);
  if (guidance) {
    await assistantRepo.add(chatId, me.id, 'assistant', guidance);
    return new Response(guidance, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-chat-id': chatId, 'x-content-type-options': 'nosniff' } });
  }
  const [history, articles] = await Promise.all([assistantRepo.messages(chatId, HISTORY), articleTitles()]);
  const messages: ChatMessage[] = [
    { role: 'system', content: systemPrompt(user, twoLang(locale), { articles, page, mode, question: message, controls: body?.controls }) },
    ...history.map((m) => ({ role: m.role === 'assistant' ? 'assistant' as const : 'user' as const, content: m.content.slice(0, 6000) })),
  ];

  const showSteps = body?.steps === true; // a page opened before steps existed would print them as text
  const enc = new TextEncoder();
  const id = chatId;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let sent = false;
      try {
        const r = await answer({ me: user, messages, tools, signal: req.signal, emit: (t) => { sent = true; controller.enqueue(enc.encode(t)); }, onStep: showSteps ? (s) => controller.enqueue(enc.encode(stepFrame(s))) : undefined });
        if (r.text) await assistantRepo.add(id, me.id, 'assistant', r.text, r.model);
        else controller.enqueue(enc.encode(BUSY[twoLang(locale)]));
      } catch (e) {
        if (!req.signal.aborted) {
          console.error('[assistant]', e instanceof Error ? `${e.name}: ${e.message}` : 'failed');
          controller.enqueue(enc.encode(`${sent ? '\n\n' : ''}${/free-models-per-day/.test(String(e)) ? USED_UP[twoLang(locale)] : BUSY[twoLang(locale)]}`));
        }
      }
      try { controller.close(); } catch { /* the employee stopped the answer */ }
    },
  });
  return new Response(stream, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-chat-id': id, 'x-content-type-options': 'nosniff' } });
}
