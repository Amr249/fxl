import 'server-only';
import { z } from 'zod';

// OpenRouter chat completions over plain fetch, same pattern as modules/ai-score/client/openrouter.ts.
const URL = 'https://openrouter.ai/api/v1/chat/completions';
const DEFAULT_MODELS = ['google/gemma-4-31b-it:free', 'nvidia/nemotron-3.5-super-vl:free', 'google/gemma-4-26b-a4b-it:free'];
const TIMEOUT_MS = 45_000;

const models = () => {
  const list = (process.env.OPENROUTER_MODELS ?? '').split(',').map((m) => m.trim()).filter(Boolean);
  return list.length ? list : DEFAULT_MODELS;
};

const clean = (max: number) => (v: string) => v.replace(/\s+/g, ' ').trim().slice(0, max);
const list = z.union([z.array(z.unknown()), z.string().transform((v) => [v])]).optional()
  .transform((a) => ((a ?? []) as unknown[]).filter((x): x is string => typeof x === 'string').map(clean(240)).filter(Boolean).slice(0, 5));
const result = z.object({
  summary: z.string().transform(clean(700)).refine((v) => v.length > 0),
  strengths: list, weaknesses: list,
  suggestions: list.refine((a) => a.length > 0),
});
export type AiReview = z.infer<typeof result>;

/** The JSON object in the model's answer: bare, inside ```json fences, or with stray text around it. */
function parse(content: string): AiReview | null {
  const from = content.indexOf('{');
  const to = content.lastIndexOf('}');
  if (from < 0 || to <= from) return null;
  try {
    const p = result.safeParse(JSON.parse(content.slice(from, to + 1)));
    return p.success ? p.data : null;
  } catch {
    return null;
  }
}

const system = (locale: 'ar' | 'en') => `You are a performance analyst at a freight and logistics brokerage that ships goods from China to Saudi Arabia and Sudan.
You receive the monthly indicators of ONE employee as JSON: numbers only, no personal data. You do not know who the employee is.
Fields: "role"; "current" = the selected month; "previous" = the month before; "trend" = the last six months, newest first; "roleAverage" = the average of all employees of the same role in the selected month; "rankInRole" of "employeesInRole" (1 = best); "now" = open items today (overdue tasks, customers owned, overdue follow-ups).
Indicators: newCustomers, replied, quotes (quotes sent), followUps, serious (serious customers), confirmed (confirmed orders), "sales:CUR" and "commission:CUR" (amounts per currency, never add currencies together), received / prepared / consolidated (goods handled in the warehouse), errorRate (% of receipts corrected later, lower is better), prepOnTime (% of containers prepared by their deadline), tasksDone, tasksOnTime (% of tasks closed by their due day).
null means there was nothing to measure, not a bad result. When "monthInProgress" is true the selected month is not over yet: do not read lower counts than the previous month as a decline by themselves.
Return ONE JSON object only, no text before or after it and no Markdown, with exactly these keys:
"summary": 2 to 3 sentences on the overall performance.
"strengths": array of 1 to 4 short points.
"weaknesses": array of 0 to 4 short points.
"suggestions": array of 2 to 4 short, practical recommendations for the manager and the employee.
Write every text in ${locale !== 'ar' ? 'English' : 'Arabic'}. Use only the numbers given, do not invent facts, and keep a fair, professional tone: these are non-binding recommendations.`;

/** Asks the model for the analysis. Null on any failure (the reason is logged, never the key). */
export async function askReview(facts: unknown, locale: 'ar' | 'en'): Promise<(AiReview & { model: string | null }) | null> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return null;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      signal: stop.signal,
      body: JSON.stringify({
        models: models(),
        messages: [{ role: 'system', content: system(locale) }, { role: 'user', content: JSON.stringify(facts) }],
        response_format: { type: 'json_object' },
        max_tokens: 3000, // the free reasoning models spend tokens on reasoning before they answer
        temperature: 0.2,
      }),
    });
    if (!res.ok) {
      console.error('[ai-review] http', res.status, (await res.text().catch(() => '')).slice(0, 300));
      return null;
    }
    const data = (await res.json()) as { error?: { code?: unknown; message?: unknown }; model?: unknown; choices?: { message?: { content?: unknown } }[] };
    // a rate-limited upstream answers 200 with an `error` object and no content
    if (data.error) {
      console.error('[ai-review] provider error', data.error.code, String(data.error.message ?? '').slice(0, 300));
      return null;
    }
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      console.error('[ai-review] empty answer', data.model);
      return null;
    }
    const parsed = parse(content);
    if (!parsed) {
      console.error('[ai-review] unreadable answer', data.model, content.slice(0, 300));
      return null;
    }
    return { ...parsed, model: typeof data.model === 'string' ? data.model.slice(0, 120) : null };
  } catch (e) {
    console.error('[ai-review]', e instanceof Error ? `${e.name}: ${e.message}` : 'request failed');
    return null;
  } finally {
    clearTimeout(timer);
  }
}
