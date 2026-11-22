'use client';

import { Alert, ButtonLink, Field, Select } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { FileUpload } from '@/ui/upload';
import { saveDocumentsAction, type DocState } from './actions';
import { dict } from './i18n';

/** General document upload: files first (FileUpload), then kind + optional order on submit. */
export function DocumentUploadForm({ locale, kinds, orders, defaultOrderId }: { locale: string; kinds: readonly string[]; orders: { id: string; orderNo: string }[]; defaultOrderId?: string }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<DocState>(saveDocumentsAction, null);
  if (state?.ok)
    return (
      <div className="flex flex-col items-start gap-4">
        <Alert tone="success">{state.ok}</Alert>
        <ButtonLink href={`/${locale}/documents`} variant="white" size="sm" icon="check">{t.close}</ButtonLink>
      </div>
    );
  const fe = state?.fieldErrors ?? {};
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {state?.error && <Alert>{state.error}</Alert>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t.kind}>
          <Select name="kind" defaultValue={kinds[0]}>
            {kinds.map((k) => <option key={k} value={k}>{t.kindOne[k] ?? k}</option>)}
          </Select>
        </Field>
        <Field label={t.linkOrder} optional={t.optional} error={fe.orderId}>
          <Select name="orderId" defaultValue={defaultOrderId ?? ''} dir="auto">
            <option value="">{t.noOrder}</option>
            {orders.map((o) => <option key={o.id} value={o.id}>{o.orderNo}</option>)}
          </Select>
        </Field>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm text-ink">{t.files}</span>
        <FileUpload name="files" kind="other" locale={locale} />
        {fe.files && <span className="text-xs text-accent-text">{fe.files}</span>}
      </div>
      <div><SubmitButton pending={pending} variant="primary" icon="upload">{t.save}</SubmitButton></div>
    </form>
  );
}
