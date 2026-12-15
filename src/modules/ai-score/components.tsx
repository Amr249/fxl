'use client';

import { Alert, Card } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { scoreCustomerAction, type AiScoreState } from './actions';
import { aiTone, type AiScoreDict } from './i18n';

const TONE = { success: 'text-success', warning: 'text-warning', accent: 'text-accent-text' };

/** `scoredAt` comes formatted from the server. `canScore` is false when no model is configured on a deployed site. */
export function AiScoreCard({ d, locale, customerId, score, canScore }: {
  d: AiScoreDict; locale: string; customerId: string; canScore: boolean;
  score: { value: number; reasons: string[]; nextStep: string | null; scoredAt: string } | null;
}) {
  const [state, action, pending] = useFormAction<AiScoreState>(scoreCustomerAction, null);
  return (
    <Card label={d.title}>
      <div className="flex flex-col gap-4">
        {score && (
          <>
            <p className={`text-4xl tabular-nums ${TONE[aiTone(score.value)]}`}><bdi dir="ltr">{score.value}<span className="text-base text-muted"> / 100</span></bdi></p>
            {score.reasons.length > 0 && (
              <ul className="flex list-disc flex-col gap-1.5 ps-5 text-sm leading-relaxed text-body">
                {score.reasons.map((r, i) => <li key={i} dir="auto">{r}</li>)}
              </ul>
            )}
            {score.nextStep && (
              <div>
                <p className="text-xs text-muted">{d.nextStep}</p>
                <p className="text-[15px] leading-relaxed text-ink" dir="auto">{score.nextStep}</p>
              </div>
            )}
            <p className="text-xs text-muted">{d.scoredAt}: {score.scoredAt}</p>
          </>
        )}
        {canScore && (
          <form onSubmit={action} className="flex flex-col gap-3">
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="id" value={customerId} />
            <div><SubmitButton pending={pending} variant={score ? 'outline' : 'accent'} icon="star">{pending ? d.scoring : score ? d.rescore : d.score}</SubmitButton></div>
            {state?.error && !pending && <Alert>{state.error}</Alert>}
          </form>
        )}
      </div>
    </Card>
  );
}
