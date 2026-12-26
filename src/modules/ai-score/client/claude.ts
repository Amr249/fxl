import 'server-only';
import { z } from 'zod';
import { AGENT_MODEL, claudeJson } from '@/modules/agent/model';

// The seriousness score through the Claude API (structured output, so the answer is always the JSON below).
const TIMEOUT_MS = 45_000;

export const aiConfigured = () => !!process.env.ANTHROPIC_API_KEY;

/** What Claude must return. The zod check below still cleans it: whole number 0-100, short texts. */
const SCHEMA = {
  type: 'object',
  properties: {
    score: { type: 'integer', description: '0 to 100, 100 = very serious and pays' },
    reasons: { type: 'array', items: { type: 'string' }, description: '2 to 4 short reasons' },
    next_step: { type: 'string', description: 'one short sentence for the sales employee' },
  },
  required: ['score', 'reasons', 'next_step'],
  additionalProperties: false,
};

const short = (max: number) => z.string().transform((v) => v.replace(/\s+/g, ' ').trim().slice(0, max));
const result = z.object({
  score: z.coerce.number().refine(Number.isFinite).transform((n) => Math.min(100, Math.max(0, Math.round(n)))),
  reasons: z.array(z.string()).transform((a) => a.map((x) => x.replace(/\s+/g, ' ').trim().slice(0, 200)).filter(Boolean).slice(0, 4)).refine((a) => a.length > 0),
  next_step: short(200).refine((v) => v.length > 0),
});
export type AiScore = z.infer<typeof result>;

const system = (locale: 'ar' | 'en') => `أنت محلل مبيعات في شركة شحن ووساطة لوجستية تنقل البضائع من الصين إلى السعودية والسودان.
ستصلك حقائق مجمّعة عن عميل واحد بصيغة JSON، بلا أي بيانات شخصية. القيمة null في حقول الأيام تعني أن الحدث لم يقع.
قدّر مدى احتمال أن يصبح هذا العميل عميلاً يدفع فعلاً، أو أن يستمر في الدفع إن كان قد دفع من قبل.
"score": عدد صحيح من 0 إلى 100 (100 = جاد جداً ويدفع).
"reasons": من 2 إلى 4 أسباب قصيرة تفسّر الدرجة.
"next_step": جملة واحدة قصيرة تقترح على موظف المبيعات الخطوة التالية.
اكتب الأسباب والخطوة التالية ${locale !== 'ar' ? 'باللغة الإنجليزية' : 'باللغة العربية'}.
اعتمد على الحقائق المعطاة فقط ولا تخترع معلومات.`;

/** Asks Claude for a score. Null on any failure (the reason is logged, never the key). */
export async function askScore(facts: unknown, locale: 'ar' | 'en'): Promise<(AiScore & { model: string | null }) | null> {
  if (!aiConfigured()) return null;
  try {
    const model = AGENT_MODEL();
    const raw = await claudeJson<unknown>({
      model, system: system(locale), schema: SCHEMA, maxTokens: 2000, effort: 'low', job: 'customer score',
      content: [{ type: 'text', text: JSON.stringify(facts) }], signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const p = result.safeParse(raw);
    if (!p.success) {
      console.error('[ai-score] unreadable answer');
      return null;
    }
    return { ...p.data, model };
  } catch (e) {
    console.error('[ai-score]', e instanceof Error ? `${e.name}: ${e.message}` : 'request failed');
    return null;
  }
}
