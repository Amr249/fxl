import 'server-only';
import { z } from 'zod';

// OpenRouter chat completions over plain fetch (runs on the Worker; no SDK).
const URL = 'https://openrouter.ai/api/v1/chat/completions';
/** Tried in order: OpenRouter moves to the next one when a model is rate-limited or down. */
const DEFAULT_MODELS = ['google/gemma-4-31b-it:free', 'nvidia/nemotron-3.5-super-vl:free', 'google/gemma-4-26b-a4b-it:free'];
const TIMEOUT_MS = 45_000;

export const aiConfigured = () => !!process.env.OPENROUTER_API_KEY;

const models = () => {
  const list = (process.env.OPENROUTER_MODELS ?? '').split(',').map((m) => m.trim()).filter(Boolean);
  return list.length ? list : DEFAULT_MODELS;
};

const short = (max: number) => z.string().transform((v) => v.replace(/\s+/g, ' ').trim().slice(0, max));
const result = z.object({
  // "78", 78.4 and 120 all end as a whole number between 0 and 100
  score: z.coerce.number().refine(Number.isFinite).transform((n) => Math.min(100, Math.max(0, Math.round(n)))),
  reasons: z.union([z.array(z.unknown()), z.string().transform((v) => [v])])
    .transform((a) => (a as unknown[]).filter((x): x is string => typeof x === 'string').map((x) => x.replace(/\s+/g, ' ').trim().slice(0, 200)).filter(Boolean).slice(0, 4))
    .refine((a) => a.length > 0),
  next_step: short(200).refine((v) => v.length > 0),
});
export type AiScore = z.infer<typeof result>;

/** The JSON object in the model's answer: bare, inside ```json fences, or with stray text around it. */
function parse(content: string): AiScore | null {
  const from = content.indexOf('{');
  const to = content.lastIndexOf('}');
  if (from < 0 || to <= from) return null;
  try {
    const raw = JSON.parse(content.slice(from, to + 1)) as Record<string, unknown>;
    const p = result.safeParse({ ...raw, next_step: raw.next_step ?? raw.nextStep });
    return p.success ? p.data : null;
  } catch {
    return null;
  }
}

const system = (locale: 'ar' | 'en') => `أنت محلل مبيعات في شركة شحن ووساطة لوجستية تنقل البضائع من الصين إلى السعودية والسودان.
ستصلك حقائق مجمّعة عن عميل واحد بصيغة JSON، بلا أي بيانات شخصية. القيمة null في حقول الأيام تعني أن الحدث لم يقع.
قدّر مدى احتمال أن يصبح هذا العميل عميلاً يدفع فعلاً، أو أن يستمر في الدفع إن كان قد دفع من قبل.
أعد كائن JSON واحداً فقط، بلا أي نص قبله أو بعده وبلا علامات Markdown، بهذه المفاتيح بالضبط:
"score": عدد صحيح من 0 إلى 100 (100 = جاد جداً ويدفع).
"reasons": مصفوفة من 2 إلى 4 أسباب قصيرة تفسّر الدرجة.
"next_step": جملة واحدة قصيرة تقترح على موظف المبيعات الخطوة التالية.
اكتب الأسباب والخطوة التالية ${locale === 'en' ? 'باللغة الإنجليزية' : 'باللغة العربية'}.
اعتمد على الحقائق المعطاة فقط ولا تخترع معلومات.`;

/** Asks the model for a score. Null on any failure (the reason is logged, never the key). */
export async function askScore(facts: unknown, locale: 'ar' | 'en'): Promise<(AiScore & { model: string | null }) | null> {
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
        max_tokens: 2000, // the free reasoning models spend tokens on reasoning before they answer
        temperature: 0.2,
      }),
    });
    if (!res.ok) {
      console.error('[ai-score] http', res.status, (await res.text().catch(() => '')).slice(0, 300));
      return null;
    }
    const data = (await res.json()) as { error?: { code?: unknown; message?: unknown }; model?: unknown; choices?: { message?: { content?: unknown } }[] };
    // a rate-limited upstream answers 200 with an `error` object and no content
    if (data.error) {
      console.error('[ai-score] provider error', data.error.code, String(data.error.message ?? '').slice(0, 300));
      return null;
    }
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      console.error('[ai-score] empty answer', data.model);
      return null;
    }
    const parsed = parse(content);
    if (!parsed) {
      console.error('[ai-score] unreadable answer', data.model, content.slice(0, 300));
      return null;
    }
    return { ...parsed, model: typeof data.model === 'string' ? data.model.slice(0, 120) : null };
  } catch (e) {
    console.error('[ai-score]', e instanceof Error ? `${e.name}: ${e.message}` : 'request failed');
    return null;
  } finally {
    clearTimeout(timer);
  }
}
