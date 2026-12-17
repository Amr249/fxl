import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import type { BetaContentBlockParam, BetaMessage, BetaMessageParam, BetaTool } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { logEvent } from './events';

// The model behind the customer agent. One round = one call: the model writes text (streamed to `onText`) and may ask for
// tools; the loop (./loop.ts) runs them and calls again. Everything about the provider lives in this file, so another
// provider (OpenRouter) can be added here later without touching the tools, the prompt or the chat window.

/** Claude Sonnet 5.5 unless AGENT_MODEL says otherwise. */
export const AGENT_MODEL = () => process.env.AGENT_MODEL || 'claude-sonnet-5-5';
export const agentConfigured = () => !!process.env.ANTHROPIC_API_KEY;

/** Sonnet 5.5 per million tokens (USD): input, output, cache read, cache write (5 minutes). */
const PRICE = { in: 2, out: 10, cacheRead: 0.1, cacheWrite: 2.5 };
/** Price per million tokens (input, output) of the models used for side calls. */
const SIDE_PRICE: Record<string, { in: number; out: number }> = { haiku: { in: 0.1, out: 0.5 }, sonnet: { in: 2, out: 10 }, opus: { in: 4, out: 20 } };
/** Cost in USD of a side call (agent_events), from its model's family. */
export const sideCostUsd = (model: string | null, input: number, output: number) => {
  const p = SIDE_PRICE[Object.keys(SIDE_PRICE).find((k) => (model ?? '').includes(k)) ?? 'sonnet'];
  return (input * p.in + output * p.out) / 1e6;
};
export const costUsd = (u: { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number }) =>
  (u.inputTokens * PRICE.in + u.outputTokens * PRICE.out + u.cacheReadTokens * PRICE.cacheRead + u.cacheWriteTokens * PRICE.cacheWrite) / 1e6;

let client: Anthropic | null = null;
const anthropic = () => (client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 2, timeout: 90_000 }));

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
export async function claudeRound(o: { system: string; messages: BetaMessageParam[]; tools: BetaTool[]; onText: (t: string) => void; signal: AbortSignal }): Promise<Round> {
  const stream = anthropic().beta.messages.stream({
    model: AGENT_MODEL(),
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
