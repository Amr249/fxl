'use client';

import { Card, Field, Input } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { analysePerformanceAction, orderCostAction, type AiReviewState, type CostState } from './actions';
import { perfDict } from './i18n';

/** "Analyse performance" button of the employee page; the result is shown by the page after it is stored. */
export function AiReviewForm({ locale, staffId, month, again }: { locale: string; staffId: string; month: string; again: boolean }) {
  const [, action, pending] = useFormAction<AiReviewState>(analysePerformanceAction, null);
  const d = perfDict(locale).ai;
  return (
    <form onSubmit={action} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={staffId} />
      <input type="hidden" name="month" value={month} />
      <SubmitButton pending={pending} variant={again ? 'outline' : 'accent'} icon="star">{pending ? d.running : again ? d.rerun : d.run}</SubmitButton>
      <p className="text-xs text-muted">{d.hint}</p>
    </form>
  );
}

/** Card on the staff order page where the accountant records the order's direct costs. */
export function CostForm({ locale, orderId, costTotal, currency }: { locale: string; orderId: string; costTotal: string | null; currency: string }) {
  const [state, action, pending] = useFormAction<CostState>(orderCostAction, null);
  const d = perfDict(locale).cost;
  return (
    <Card title={d.title}>
      <form onSubmit={action} className="flex flex-col gap-3" noValidate>
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="orderId" value={orderId} />
        <Field label={`${d.label} (${currency})`}>
          <Input name="cost" type="number" step="0.01" defaultValue={costTotal === null ? '' : String(Number(costTotal))} aria-invalid={!!state?.error} />
        </Field>
        <div className="flex items-center gap-3">
          <SubmitButton pending={pending} size="sm" variant="outline" icon={false}>{d.save}</SubmitButton>
          {state?.ok && <span className="text-xs text-muted">{state.ok}</span>}
          {state?.error && <span className="text-xs text-accent-text">{state.error}</span>}
        </div>
      </form>
    </Card>
  );
}
