'use client';

import { useState } from 'react';
import { Group } from '@/modules/orders/form-bits';
import { Alert, Button, Choice, Field, Input, Textarea } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { FileUpload } from '@/ui/upload';
import { addInspectionReportAction, type InspectionFormState } from './actions';
import { dict } from './i18n';
import { INSPECTION_RESULTS } from './schema';

/** Staff: write an inspection report. After saving, "add another" starts a clean form. */
export function InspectionReportForm({ locale, orderId, today }: { locale: string; orderId: string; today: string }) {
  const [n, setN] = useState(0);
  return <ReportForm key={n} locale={locale} orderId={orderId} today={today} onAgain={() => setN((x) => x + 1)} />;
}

function ReportForm({ locale, orderId, today, onAgain }: { locale: string; orderId: string; today: string; onAgain: () => void }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<InspectionFormState>(addInspectionReportAction, null);
  const err = (f: string) => state?.fields?.[f];

  if (state?.ok)
    return (
      <div className="flex flex-col gap-3">
        <Alert tone="success">{state.ok}</Alert>
        <div><Button type="button" variant="outline" size="sm" icon="plus" onClick={onAgain}>{t.staffTitle}</Button></div>
      </div>
    );

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="orderId" value={orderId} />
      {state?.error && <Alert>{state.error}</Alert>}
      <Group label={t.result} error={err('result')}>
        <Choice name="result" cols={3} options={INSPECTION_RESULTS.map((r) => ({ value: r, label: t.results[r] }))} />
      </Group>
      <Field label={t.summary} hint={t.summaryHint} error={err('summary')}>
        <Textarea name="summary" maxLength={4000} aria-invalid={!!err('summary')} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-3">
        <Field label={t.checkedQty} optional={t.optional} error={err('checkedQty')}>
          <Input name="checkedQty" type="number" min={0} step="1" aria-invalid={!!err('checkedQty')} />
        </Field>
        <Field label={t.defectQty} optional={t.optional} error={err('defectQty')}>
          <Input name="defectQty" type="number" min={0} step="1" aria-invalid={!!err('defectQty')} />
        </Field>
        <Field label={t.inspectedAt} error={err('inspectedAt')}>
          <Input name="inspectedAt" type="date" max={today} defaultValue={today} dir="ltr" className="text-start" aria-invalid={!!err('inspectedAt')} />
        </Field>
      </div>
      <Group label={t.photos} hint={t.photosHint}>
        <FileUpload name="photos" kind="other" orderId={orderId} locale={locale} accept=".jpg,.jpeg,.png,.webp,.heic,.pdf" />
      </Group>
      <div><SubmitButton pending={pending} icon="check">{t.save}</SubmitButton></div>
    </form>
  );
}
