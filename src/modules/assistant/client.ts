import 'server-only';
import type { BetaContentBlockParam, BetaMessageParam, BetaTool, BetaToolResultBlockParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { AGENT_MODEL, anthropic } from '@/modules/agent/model';
import { logEvent } from '@/modules/agent/events';
import { cleanText, stepOf, stepResult, type Step } from './steps';
import type { AssistantTool, AssistantUser } from './tools';

// The staff assistant on the Claude API: streamed, with tool calling. Same client and model as the customer agent
// (modules/agent/model.ts); ASSISTANT_MODEL overrides the model for the staff side only.
const MAX_ROUNDS = 8; // tool rounds before the model must answer
const MAX_TOOL_CHARS = 14_000;

export const assistantConfigured = () => !!process.env.ANTHROPIC_API_KEY;
const model = () => process.env.ASSISTANT_MODEL || AGENT_MODEL();

/** The conversation as the route builds it: one system prompt, then the saved user / assistant turns. */
export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

/**
 * Answers the conversation. The model reads data only through `tools`, which are already limited to what `me` may see.
 * Text is passed to `emit` while it is written, and every look at the data to `onStep` when it starts and ends. Returns the whole answer and the model that wrote it.
 */
export async function answer(o: { me: AssistantUser; messages: ChatMessage[]; tools: AssistantTool[]; emit: (t: string) => void; onStep?: (s: Step) => void; signal: AbortSignal }) {
  if (!assistantConfigured()) throw new Error('config');
  const byName = new Map(o.tools.map((t) => [t.name, t]));
  const system = o.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const messages: BetaMessageParam[] = o.messages.filter((m) => m.role !== 'system' && m.content.trim()).map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
  while (messages[0]?.role === 'assistant') messages.shift(); // the API wants the user to speak first
  // the descriptions and schemas never change inside a request, so the start of every round is read from the cache
  const tools: BetaTool[] = o.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters as BetaTool['input_schema'] }));

  let full = '', used: string | null = null;
  let stepNo = 0, input = 0, output = 0;
  const emit = (raw: string) => { const t = cleanText(raw); full += t; o.emit(t); };
  try {
    for (let i = 0; i < MAX_ROUNDS; i++) {
      const last = i === MAX_ROUNDS - 1;
      let wrote = false;
      const stream = anthropic().beta.messages.stream({
        model: model(), max_tokens: 8000, system, messages, tools,
        // the last round must answer: tools stay listed (the history refers to them) but cannot be called
        ...(last ? { tool_choice: { type: 'none' as const } } : {}),
        output_config: { effort: 'low' },
        cache_control: { type: 'ephemeral' },
      }, { signal: o.signal });
      stream.on('text', (t) => { wrote = true; emit(t); });
      const m = await stream.finalMessage();
      used = m.model;
      input += m.usage.input_tokens + (m.usage.cache_read_input_tokens ?? 0) + (m.usage.cache_creation_input_tokens ?? 0);
      output += m.usage.output_tokens;
      if (m.stop_reason === 'refusal') break;
      const calls = m.content.filter((b) => b.type === 'tool_use');
      if (!calls.length) break;
      if (wrote) emit('\n\n');
      // the whole answer goes back as it came (thinking included), then one result for each tool it asked for
      messages.push({ role: 'assistant', content: m.content as BetaContentBlockParam[] });
      const results: BetaToolResultBlockParam[] = [];
      for (const c of calls) {
        if (c.type !== 'tool_use') continue;
        const tool = byName.get(c.name);
        const given: Record<string, unknown> = c.input && typeof c.input === 'object' && !Array.isArray(c.input) ? (c.input as Record<string, unknown>) : {};
        const step = stepOf(stepNo++, c.name, given);
        let out: unknown;
        if (!tool) out = { error: 'no_permission' }; // a tool this employee does not have
        else {
          o.onStep?.(step);
          try {
            out = await tool.run(o.me, given);
          } catch (e) {
            console.error('[assistant] tool', c.name, e instanceof Error ? `${e.name}: ${e.message}` : 'failed');
            out = { error: 'failed' };
          }
        }
        o.onStep?.(stepResult(step, out));
        results.push({ type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(out ?? null).slice(0, MAX_TOOL_CHARS) });
      }
      messages.push({ role: 'user', content: results });
    }
  } finally {
    // recorded with the customer agent's side calls, so the cost dashboard shows the staff assistant too
    if (input || output) await logEvent({ kind: 'helper', note: 'staff assistant', model: used, inputTokens: input, outputTokens: output });
  }
  return { text: full.trim(), model: used };
}
