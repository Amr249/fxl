'use client';

import { useState } from 'react';
import { Alert, Field, Select } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { FileUpload } from '@/ui/upload';
import { dict } from './i18n';
import { attachOrderDocumentsAction, type StaffDocState } from './staff-actions';

/** Staff: attach shipment documents to an order. `kinds` = [value, label] the employee may file. */
export function StaffDocumentForm({ locale, orderId, kinds }: { locale: string; orderId: string; kinds: [string, string][] }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<StaffDocState>(attachOrderDocumentsAction, null);
  const [internal, setInternal] = useState(false);
  return (
    <form key={state?.ok ? 'done' : 'form'} onSubmit={onSubmit} noValidate className="mt-5 flex flex-col gap-4 border-t border-line pt-5">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="orderId" value={orderId} />
      {state?.error && <Alert>{state.error}</Alert>}
      {state?.ok && <Alert tone="success">{state.ok}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.kind}>
          <Select name="kind" defaultValue={kinds[0]?.[0]}>
            {kinds.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </Select>
        </Field>
        <label className="flex items-center gap-2 self-end pb-3 text-sm text-ink">
          <input type="checkbox" name="internal" value="1" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
          {t.internalOnly}
        </label>
      </div>
      <FileUpload key={internal ? 'i' : 'c'} name="files" kind="other" orderId={orderId} internal={internal} locale={locale} compact />
      <div><SubmitButton pending={pending} icon="check">{t.save}</SubmitButton></div>
    </form>
  );
}
