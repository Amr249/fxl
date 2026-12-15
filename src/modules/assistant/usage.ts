import 'server-only';

// What is left of today's free AI allowance. The count comes from OpenRouter itself, so it covers everything that uses the
// account (assistant, customer score, performance review, the test site). It starts again at 00:00 UTC = 3 AM Saudi time = 8 AM China time.
const URL = 'https://openrouter.ai/api/v1/key';
const FRESH_MS = 60_000;
/** One answer takes 1 to 4 model calls: the question, then a call after each look at the data. */
const CALLS_PER_ANSWER = 2.5;

type Allowance = { limit: number; remaining: number };
let seen: { at: number; day: string; v: Allowance } | null = null;
const today = () => new Date().toISOString().slice(0, 10);

/** Null when OpenRouter does not say (then nothing is shown and nothing is blocked). `fresh` skips the one-minute memory. */
export async function allowance(fresh = false): Promise<Allowance | null> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return null;
  if (!fresh && seen && seen.day === today() && Date.now() - seen.at < FRESH_MS) return seen.v;
  try {
    const res = await fetch(URL, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const f = ((await res.json()) as { data?: { free_model_daily_requests?: { limit?: unknown; remaining?: unknown } } }).data?.free_model_daily_requests;
    if (typeof f?.limit !== 'number' || typeof f.remaining !== 'number' || f.limit <= 0) return null;
    const v = { limit: f.limit, remaining: Math.max(0, f.remaining) };
    seen = { at: Date.now(), day: today(), v };
    return v;
  } catch {
    return null;
  }
}

export type AssistantUsage = { left: number; total: number };
/** Answers left today for one employee: the company's allowance or their own daily limit, whichever ends first. */
export function answersLeft(a: Allowance | null, asked: number, ownLimit: number): AssistantUsage | null {
  if (!a) return null;
  const answers = (calls: number) => (calls > 0 ? Math.max(1, Math.floor(calls / CALLS_PER_ANSWER)) : 0);
  const total = Math.min(answers(a.limit), ownLimit);
  return { total, left: Math.min(total, answers(a.remaining), Math.max(0, ownLimit - asked)) };
}
