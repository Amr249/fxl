import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { sql, type AnyColumn } from 'drizzle-orm';
import type { BetaContentBlockParam, BetaMessage, BetaMessageParam, BetaTool } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { logEvent } from './events';

// The model behind the customer agent. One round = one call: the model writes text (streamed to `onText`) and may ask for
// tools; the loop (./loop.ts) runs them and calls again. The one Claude client of the app lives here: the staff assistant,
// the customer score and the performance review use it too (ANTHROPIC_API_KEY).

/** Questions, answers and writing: Claude Sonnet 5.6 unless AGENT_MODEL says otherwise. */
export const AGENT_MODEL = () => process.env.AGENT_MODEL || 'claude-sonnet-5-6';
/** Actions (preparing, changing or sending a request, quotes, uploads): Claude Opus 5.6 unless AGENT_ACTION_MODEL says otherwise. */
export const ACTION_MODEL = () => process.env.AGENT_ACTION_MODEL || 'claude-opus-5-6';
export const agentConfigured = () => !!process.env.ANTHROPIC_API_KEY;

/** USD per million tokens (input, output, cache read, cache write 5 minutes) by model family: Opus 5.6, Sonnet 5.6, Haiku 5.5. */
const PRICE = {
  opus: { in: 4, out: 20, cacheRead: 0.2, cacheWrite: 5 },
  sonnet: { in: 2, out: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  haiku: { in: 0.1, out: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
};
const priceOf = (model: string | null | undefined) => PRICE[(Object.keys(PRICE) as (keyof typeof PRICE)[]).find((k) => (model ?? '').includes(k)) ?? 'sonnet'];
/** Cost in USD of a side call (agent_events), from its model's family. */
export const sideCostUsd = (model: string | null, input: number, output: number) => {
  const p = priceOf(model);
  return (input * p.in + output * p.out) / 1e6;
};
/** Cost in USD of agent messages of one model (Sonnet when unknown). */
export const costUsd = (u: { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number }, model?: string | null) => {
  const p = priceOf(model);
  return (u.inputTokens * p.in + u.outputTokens * p.out + u.cacheReadTokens * p.cacheRead + u.cacheWriteTokens * p.cacheWrite) / 1e6;
};
/** SQL sum of the cost in USD of agent_messages rows, each priced by its own model (Opus rows cost twice Sonnet rows). */
export const costSql = (m: { model: AnyColumn; inputTokens: AnyColumn; outputTokens: AnyColumn; cacheReadTokens: AnyColumn; cacheWriteTokens: AnyColumn }) => {
  const row = (p: (typeof PRICE)['sonnet']) => sql`(${m.inputTokens} * ${p.in} + ${m.outputTokens} * ${p.out} + ${m.cacheReadTokens} * ${p.cacheRead} + ${m.cacheWriteTokens} * ${p.cacheWrite})`;
  return sql<number>`coalesce(sum(case when ${m.model} ilike '%opus%' then ${row(PRICE.opus)} when ${m.model} ilike '%haiku%' then ${row(PRICE.haiku)} else ${row(PRICE.sonnet)} end), 0)::float8 / 1000000`;
};

let client: Anthropic | null = null;
export const anthropic = () => (client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 2, timeout: 90_000 }));

export type Round = { message: BetaMessage };

/** A small, fast model for side jobs (picking the articles that answer a question). */
export const HELPER_MODEL = () => process.env.AGENT_HELPER_MODEL || 'claude-haiku-5-5';

/**
 * One call that must answer with JSON matching `schema` (structured output). Used for side jobs inside a tool:
 * choosing articles, reading an uploaded document. Returns null when the model declines or the answer is cut off.
 */
export async function claudeJson<T>(o: {
  model: string; system: string; content: BetaContentBlockParam[]; schema: Record<string, unknown>;
  maxTokens?: number; effort?: 'low' | 'medium' | 'high'; signal?: AbortSignal;
  /** What the call is for, recorded with its tokens for the cost dashboard (e.g. "search", "read file", "check"). */
  job?: string; chatId?: string | null;
}): Promise<T | null> {
  const m = await anthropic().beta.messages.create({
    model: o.model,
    max_tokens: o.maxTokens ?? 4000,
    system: o.system,
    messages: [{ role: 'user', content: o.content }],
    output_config: { effort: o.effort ?? 'low', format: { type: 'json_schema', schema: o.schema } },
  }, { signal: o.signal });
  await logEvent({ kind: 'helper', chatId: o.chatId, note: o.job ?? '', model: m.model, inputTokens: m.usage.input_tokens + (m.usage.cache_read_input_tokens ?? 0), outputTokens: m.usage.output_tokens });
  if (m.stop_reason === 'refusal' || m.stop_reason === 'max_tokens') return null;
  const t = m.content.find((b) => b.type === 'text');
  if (!t || t.type !== 'text') return null;
  try { return JSON.parse(t.text) as T; } catch { return null; }
}

/**
 * One streamed call. The system prompt and the tools never change inside a conversation and the history is only ever
 * appended to, so the start of each call is read from the cache and earlier thinking stays valid.
 */
export async function claudeRound(o: { model?: string; system: string; messages: BetaMessageParam[]; tools: BetaTool[]; onText: (t: string) => void; signal: AbortSignal }): Promise<Round> {
  const stream = anthropic().beta.messages.stream({
    model: o.model ?? AGENT_MODEL(),
    max_tokens: 16000,
    system: o.system,
    messages: o.messages,
    tools: o.tools,
    output_config: { effort: 'medium' },
    cache_control: { type: 'ephemeral' },
    // a request a safety check declines is answered by the next suitable model inside the same call
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
  }, { signal: o.signal });
  stream.on('text', (t) => o.onText(t));
  return { message: await stream.finalMessage() };
}
