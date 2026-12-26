import 'server-only';
import { z } from 'zod';

import { AGENT_MODEL, claudeJson } from '@/modules/agent/model';

// The monthly performance review through the Claude API (structured output), same pattern as modules/ai-score/client/claude.ts.
const TIMEOUT_MS = 60_000;
const texts = { type: 'array', items: { type: 'string' } };
const SCHEMA = {
  type: 'object',
  properties: { summary: { type: 'string' }, strengths: texts, weaknesses: texts, suggestions: texts },
  required: ['summary', 'strengths', 'weaknesses', 'suggestions'],
  additionalProperties: false,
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

const system = (locale: 'ar' | 'en') => `You are a performance analyst at a freight and logistics brokerage that ships goods from China to Saudi Arabia and Sudan.
You receive the monthly indicators of ONE employee as JSON: numbers only, no personal data. You do not know who the employee is.
Fields: "role"; "current" = the selected month; "previous" = the month before; "trend" = the last six months, newest first; "roleAverage" = the average of all employees of the same role in the selected month; "rankInRole" of "employeesInRole" (1 = best); "now" = open items today (overdue tasks, customers owned, overdue follow-ups).
Indicators: newCustomers, replied, quotes (quotes sent), followUps, serious (serious customers), confirmed (confirmed orders), "sales:CUR" and "commission:CUR" (amounts per currency, never add currencies together), received / prepared / consolidated (goods handled in the warehouse), errorRate (% of receipts corrected later, lower is better), prepOnTime (% of containers prepared by their deadline), tasksDone, tasksOnTime (% of tasks closed by their due day).
null means there was nothing to measure, not a bad result. When "monthInProgress" is true the selected month is not over yet: do not read lower counts than the previous month as a decline by themselves.
Answer with these keys:
"summary": 2 to 3 sentences on the overall performance.
"strengths": array of 1 to 4 short points.
"weaknesses": array of 0 to 4 short points.
"suggestions": array of 2 to 4 short, practical recommendations for the manager and the employee.
Write every text in ${locale !== 'ar' ? 'English' : 'Arabic'}. Use only the numbers given, do not invent facts, and keep a fair, professional tone: these are non-binding recommendations.`;

/** Asks Claude for the analysis. Null on any failure (the reason is logged, never the key). */
export async function askReview(facts: unknown, locale: 'ar' | 'en'): Promise<(AiReview & { model: string | null }) | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  try {
    const model = AGENT_MODEL();
    const raw = await claudeJson<unknown>({
      model, system: system(locale), schema: SCHEMA, maxTokens: 3000, effort: 'low', job: 'performance review',
      content: [{ type: 'text', text: JSON.stringify(facts) }], signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const p = result.safeParse(raw);
    if (!p.success) {
      console.error('[ai-review] unreadable answer');
      return null;
    }
    return { ...p.data, model };
  } catch (e) {
    console.error('[ai-review]', e instanceof Error ? `${e.name}: ${e.message}` : 'request failed');
    return null;
  }
}
