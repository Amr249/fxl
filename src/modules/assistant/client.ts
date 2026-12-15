import 'server-only';
import { cleanText, stepOf, stepResult, type Step } from './steps';
import type { AssistantTool, AssistantUser } from './tools';

// OpenRouter chat completions with tool calling, streamed, over plain fetch (runs on the Worker; no SDK).
const URL = 'https://openrouter.ai/api/v1/chat/completions';
/** Tried in order: OpenRouter moves to the next one when a model is rate-limited or down. All free and tool-capable. */
const DEFAULT_MODELS = ['nvidia/nemotron-3-ultra-550b-a55b:free', 'nvidia/nemotron-3.5-super-vl:free', 'google/gemma-4-31b-it:free'];
const ROUND_TIMEOUT_MS = 60_000;
const MAX_ROUNDS = 8; // tool rounds before the model must answer
const MAX_TOOL_CHARS = 14_000;

export const assistantConfigured = () => !!process.env.OPENROUTER_API_KEY;
const models = () => {
  const list = (process.env.ASSISTANT_MODELS ?? '').split(',').map((m) => m.trim()).filter(Boolean);
  return list.length ? list : DEFAULT_MODELS;
};

type Call = { id: string; name: string; args: string };
export type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[] }
  | { role: 'tool'; tool_call_id: string; content: string };

/** One streamed model turn: text goes to `emit` as it arrives; tool calls are collected. */
async function round(key: string, messages: ChatMessage[], tools: AssistantTool[], emit: (t: string) => void, signal: AbortSignal) {
  const stop = new AbortController();
  const abort = () => stop.abort();
  signal.addEventListener('abort', abort);
  const timer = setTimeout(abort, ROUND_TIMEOUT_MS);
  try {
    const res = await fetch(URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-Title': 'FXL Portal' },
      signal: stop.signal,
      body: JSON.stringify({
        models: models(), messages, stream: true, temperature: 0.2, max_tokens: 4000,
        ...(tools.length ? { tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })), tool_choice: 'auto' } : {}),
      }),
    });
    if (!res.ok || !res.body) throw new Error(`http ${res.status} ${(await res.text().catch(() => '')).slice(0, 300)}`);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    const calls: Call[] = [];
    let buf = '', text = '', model: string | null = null;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        let j: { error?: { message?: unknown }; model?: unknown; choices?: { delta?: { content?: unknown; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[] } }[] };
        try { j = JSON.parse(data); } catch { continue; }
        if (j.error) throw new Error(`provider ${String(j.error.message ?? '').slice(0, 300)}`);
        if (typeof j.model === 'string') model = j.model.slice(0, 120);
        const d = j.choices?.[0]?.delta;
        if (!d) continue;
        if (typeof d.content === 'string' && d.content) { text += d.content; emit(d.content); }
        for (const c of d.tool_calls ?? []) {
          const i = c.index ?? 0;
          calls[i] ??= { id: '', name: '', args: '' };
          if (c.id) calls[i].id = c.id;
          if (c.function?.name) calls[i].name += c.function.name;
          if (c.function?.arguments) calls[i].args += c.function.arguments;
        }
      }
    }
    return { text, model, calls: calls.filter((c) => c && c.name) };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

/**
 * Answers the conversation. The model reads data only through `tools`, which are already limited to what `me` may see.
 * Text is passed to `emit` while it is written, and every look at the data to `onStep` when it starts and ends. Returns the whole answer and the model that wrote it.
 */
export async function answer(o: { me: AssistantUser; messages: ChatMessage[]; tools: AssistantTool[]; emit: (t: string) => void; onStep?: (s: Step) => void; signal: AbortSignal }) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error('config');
  const byName = new Map(o.tools.map((t) => [t.name, t]));
  const messages = [...o.messages];
  let full = '', model: string | null = null;
  let stepNo = 0;
  const emit = (raw: string) => { const t = cleanText(raw); full += t; o.emit(t); };
  for (let i = 0; i < MAX_ROUNDS; i++) {
    const last = i === MAX_ROUNDS - 1;
    const r = await round(key, messages, last ? [] : o.tools, emit, o.signal);
    model = r.model ?? model;
    if (!r.calls.length) break;
    if (r.text) emit('\n\n');
    messages.push({ role: 'assistant', content: r.text || null, tool_calls: r.calls.map((c, n) => ({ id: c.id || `call_${i}_${n}`, type: 'function', function: { name: c.name, arguments: c.args || '{}' } })) });
    for (const [n, c] of r.calls.entries()) {
      const tool = byName.get(c.name);
      let out: unknown;
      let step = stepOf(stepNo++, c.name, {});
      if (!tool) out = { error: 'no_permission' }; // a tool this employee does not have
      else {
        try {
          const args = c.args ? JSON.parse(c.args) : {};
          const given: Record<string, unknown> = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
          step = stepOf(step.i, c.name, given);
          o.onStep?.(step);
          out = await tool.run(o.me, given);
        } catch (e) {
          console.error('[assistant] tool', c.name, e instanceof Error ? `${e.name}: ${e.message}` : 'failed');
          out = { error: 'failed' };
        }
      }
      o.onStep?.(stepResult(step, out));
      messages.push({ role: 'tool', tool_call_id: c.id || `call_${i}_${n}`, content: JSON.stringify(out ?? null).slice(0, MAX_TOOL_CHARS) });
    }
  }
  return { text: full.trim(), model };
}
