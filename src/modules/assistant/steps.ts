// What the assistant is doing while it works: one step per look at the data. The server sends them inside the answer's
// text stream as \x1e{json}\x1e frames; the chat takes them out and shows them above the answer (thinking.tsx).
export type Step = {
  i: number; // order of the step; a later frame with the same number replaces the earlier one
  s: 'run' | 'done' | 'fail';
  k: string; // tool name, or the data area for the general analyst
  q?: string; // what was searched for, when a person would recognise it
  n?: number; // records found
};
const MARK = '\x1e';
export const stepFrame = (s: Step) => `${MARK}${JSON.stringify(s)}${MARK}`;
export const cleanText = (t: string) => t.replaceAll(MARK, '');

/** Splits what has arrived so far into the answer's text and the steps. A frame that is still arriving is left out. */
export function readStream(raw: string): { text: string; steps: Step[] } {
  const parts = raw.split(MARK);
  const steps = new Map<number, Step>();
  let text = '';
  parts.forEach((p, n) => {
    if (n % 2 === 0) { text += p; return; }
    if (n === parts.length - 1) return;
    try {
      const s = JSON.parse(p) as Step;
      if (typeof s.i === 'number' && typeof s.k === 'string') steps.set(s.i, s);
    } catch { /* a broken frame is only a missing step */ }
  });
  return { text: text.trimStart(), steps: [...steps.values()] };
}

const WORDS = ['q', 'query', 'search', 'name', 'customer', 'orderNo', 'order', 'no', 'code', 'employee', 'ref', 'month', 'topic', 'account'];
const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
/** The part of a tool call worth showing: the words searched for, never ids or field names. */
export function stepOf(i: number, tool: string, args: Record<string, unknown>): Step {
  const k = tool === 'analyse_data' && typeof args.dataset === 'string' ? args.dataset.slice(0, 40) : tool;
  const q = WORDS.map((w) => args[w]).find((v): v is string => typeof v === 'string' && !!v.trim() && !UUID.test(v));
  return { i, s: 'run', k, ...(q ? { q: cleanText(q).replace(/\s+/g, ' ').trim().slice(0, 60) } : {}) };
}
export function stepResult(step: Step, out: unknown): Step {
  const o = out && typeof out === 'object' ? (out as Record<string, unknown>) : null;
  if (o && 'error' in o) return { ...step, s: 'fail' };
  const n = [o?.total, o?.matching_records].find((v): v is number => typeof v === 'number');
  return { ...step, s: 'done', ...(n === undefined ? {} : { n }) };
}
