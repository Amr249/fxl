import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import type { BetaContentBlockParam, BetaMessageParam, BetaToolResultBlockParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { logEvent } from './events';
import { BLOCKED_REPLY, checkMessage } from './guard';
import { claudeRound, ACTION_MODEL, AGENT_MODEL } from './model';
import type { Draft } from './draft';
import { agentPrompt } from './prompt';
import { agentRepo } from './repo';
import { agentTools, runTool, type ToolCtx } from './tools';

// One answer of the customer agent: the customer's message, then model calls and tool runs until the model has answered.
// Every turn is saved as the model saw it and the history is only ever appended to (earlier thinking stays valid).

const MAX_ROUNDS = 10;

/** Tools that change something for the customer: when Sonnet reaches for one, the rest of the answer is written by Opus. */
const ACTION_TOOLS = new Set(['update_shipping_draft', 'start_request', 'update_request', 'quote_decision', 'prepare_confirmation', 'upload_to_order', 'continue_earlier_request', 'request_upload', 'read_upload', 'read_attached']);
/** A request is being prepared in this chat and not sent yet: short replies ("yes", "air") belong to it. */
const requestInProgress = (chat: ToolCtx['chat']) => {
  if (chat.orderId) return false;
  const d = (chat.draft ?? {}) as Draft;
  return Object.keys(d).some((k) => k !== 'key') || !!(chat.ui as { upload?: string[] } | null)?.upload?.length;
};

/** Text the customer sees from a model message. */
const visibleText = (content: unknown) =>
  Array.isArray(content) ? content.filter((b): b is { type: 'text'; text: string } => b?.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('') : '';

export const SORRY = {
  ar: 'عذراً، المساعد غير متاح الآن. حاول بعد قليل أو تواصل مع فريق فليكس من صفحة الدعم.',
  en: 'Sorry, the assistant is not available right now. Try again shortly or contact FXL from the support page.',
  zh: '抱歉，助手暂时无法使用。请稍后再试，或通过支持页面联系 FXL。',
};
const sorry = (locale: string) => SORRY[locale as keyof typeof SORRY] ?? SORRY.ar;

export async function answer(ctx: ToolCtx, userText: string, emit: (t: string) => void, signal: AbortSignal) {
  // guardrails: a message that tries to take control of the assistant never reaches it
  const check = await checkMessage(userText, ctx.chat.id);
  if (!check.ok) {
    const reply = BLOCKED_REPLY[ctx.locale as keyof typeof BLOCKED_REPLY] ?? BLOCKED_REPLY.ar;
    await agentRepo.add(ctx.chat.id, 'blocked', [], userText);
    await agentRepo.add(ctx.chat.id, 'guard', [], reply);
    await logEvent({ kind: 'blocked', chatId: ctx.chat.id, note: `${check.reason} — «${userText.slice(0, 300)}»` });
    emit(reply);
    return;
  }
  await agentRepo.add(ctx.chat.id, 'user', [{ type: 'text', text: userText }], userText.startsWith('[upload]') && !userText.startsWith('[upload] attached') ? '' : userText.replace(/\[upload\] attached: /, '📎 '));
  // a new message: the buttons of the last answer are gone, except the upload buttons, which stay until the request is sent
  const was = ctx.chat.ui as { upload?: string[]; uploadOrder?: { id: string; orderNo: string } } | null;
  const keep = was?.upload;
  // upload buttons for an existing request stay too, even after this chat sent its own request
  const next = keep?.length && was?.uploadOrder ? { upload: keep, uploadOrder: was.uploadOrder } : keep?.length && !ctx.chat.orderId ? { upload: keep } : {};
  ctx.chat.ui = next;
  await agentRepo.setUi(ctx.chat.id, next);

  const history = await agentRepo.history(ctx.chat.id);
  const messages: BetaMessageParam[] = history.filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content as BetaContentBlockParam[] }));
  const system = agentPrompt({ ...ctx.customer, locale: ctx.locale });
  const tools = agentTools();
  // Opus 5.6 for actions (a request to prepare, change or send), Sonnet 5.6 for questions and answers. Switching between
  // them inside a chat is safe: the history is only appended to, and thinking the other model cannot read is dropped by the API.
  let model = check.action || requestInProgress(ctx.chat) ? ACTION_MODEL() : AGENT_MODEL();

  let wrote = false;
  for (let i = 0; i < MAX_ROUNDS; i++) {
    let round;
    try {
      round = await claudeRound({ model, system, messages, tools, signal, onText: (t) => { wrote = true; emit(t); } });
    } catch (e) {
      if (signal.aborted) return;
      const why = e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e instanceof Error ? `${e.name}: ${e.message}` : 'failed';
      console.error('[agent]', why);
      await logEvent({ kind: 'error', chatId: ctx.chat.id, note: why });
      emit(`${wrote ? '\n\n' : ''}${sorry(ctx.locale)}`);
      return;
    }
    const m = round.message;
    const u = m.usage;
    await agentRepo.add(ctx.chat.id, 'assistant', m.content, visibleText(m.content), {
      model: m.model, inputTokens: u.input_tokens, outputTokens: u.output_tokens, cacheReadTokens: u.cache_read_input_tokens ?? 0, cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
    });
    messages.push({ role: 'assistant', content: m.content as BetaContentBlockParam[] });

    if (m.stop_reason === 'refusal') { if (!wrote) emit(sorry(ctx.locale)); return; }
    const calls = m.content.filter((b) => b.type === 'tool_use');
    if (m.stop_reason !== 'tool_use' || !calls.length) {
      if (m.stop_reason === 'max_tokens' && !wrote) emit(sorry(ctx.locale));
      return;
    }
    if (wrote) emit('\n\n');
    if (calls.some((c) => c.type === 'tool_use' && ACTION_TOOLS.has(c.name))) model = ACTION_MODEL();
    // all results of one model message go back together, in one message
    const results: BetaToolResultBlockParam[] = [];
    for (const c of calls) {
      if (c.type !== 'tool_use') continue;
      const r = await runTool(ctx, c.name, c.input);
      results.push({ type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(r.out ?? null).slice(0, 20_000), ...(r.error ? { is_error: true } : {}) });
    }
    await agentRepo.add(ctx.chat.id, 'user', results, '');
    messages.push({ role: 'user', content: results });
  }
  emit(`\n\n${sorry(ctx.locale)}`);
}

export const agentModelName = AGENT_MODEL;
