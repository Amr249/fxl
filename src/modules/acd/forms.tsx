'use client';

import { useState } from 'react';
import { Alert, Checkbox, Choice, Field, Input, Select, Textarea } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { FileUpload } from '@/ui/upload';
import { acdCustomerFilesAction, acdCustomerSetByAction, acdFilesAction, acdMoveAction, acdSaveAction, acdSetByAction, acdUnlockAction, type AcdState } from './actions';
import { ACD_BY, ACD_CURRENCIES, acdDict, type AcdStatus } from './i18n';

function Result({ state }: { state: AcdState }) {
  if (state?.error) return <Alert>{state.error}</Alert>;
  return null;
}

/** "Who obtains the ACD certificate: you, or FXL?" — the customer's order page (customer) and the staff order page. */
export function AcdByForm({ locale, orderId, current, customer, go }: { locale: string; orderId: string; current?: string | null; customer?: boolean; go?: boolean }) {
  const d = acdDict(locale);
  const [state, onSubmit, pending] = useFormAction<AcdState>(customer ? acdCustomerSetByAction : acdSetByAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="orderId" value={orderId} />
      {go && <input type="hidden" name="go" value="order" />}
      {customer ? (
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-3 text-[15px] text-ink">{d.question}</legend>
          <Choice name="by" defaultValue={current ?? undefined} options={ACD_BY.map((b) => ({ value: b, label: d.byCustomer[b] }))} />
        </fieldset>
      ) : (
        <Field label={d.question}>
          <Select name="by" defaultValue={current ?? 'fxl'}>{ACD_BY.map((b) => <option key={b} value={b}>{d.by[b]}</option>)}</Select>
        </Field>
      )}
      <div className="flex items-center gap-3">
        <SubmitButton pending={pending} variant={current ? 'outline' : 'accent'} size="sm" icon="check">{d.save}</SubmitButton>
        {state?.ok && <span className="text-sm text-muted">{state.ok}</span>}
      </div>
      <Result state={state} />
    </form>
  );
}

/** Certificate number, note, assignee (manage) and the declared values (values): only the parts this employee may change are rendered. */
export function AcdSaveForm({ locale, cert, manage, values, assignees }: {
  locale: string; manage: boolean; values: boolean;
  cert: { id: string; certificateNo: string | null; note: string | null; assigneeId: string | null; goodsValue: string | null; freightValue: string | null; currency: string };
  /** Employees this viewer may name; null = may not change the assignee. */
  assignees: { id: string; name: string }[] | null;
}) {
  const d = acdDict(locale);
  const [state, onSubmit, pending] = useFormAction<AcdState>(acdSaveAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={cert.id} />
      {assignees && (
        <Field label={d.assignee}>
          <Select name="assigneeId" defaultValue={cert.assigneeId ?? ''}>
            <option value="">{d.nobody}</option>
            {assignees.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
      )}
      {values && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label={d.goodsValue}><Input name="goodsValue" type="number" step="0.01" min={0} defaultValue={cert.goodsValue ?? ''} /></Field>
            <Field label={d.freightValue}><Input name="freightValue" type="number" step="0.01" min={0} defaultValue={cert.freightValue ?? ''} /></Field>
          </div>
          <Field label={d.currency}>
            <Select name="currency" defaultValue={cert.currency} dir="ltr">{ACD_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
          </Field>
        </>
      )}
      {manage && (
        <>
          <Field label={d.certificateNo} optional={d.optional}><Input name="certificateNo" defaultValue={cert.certificateNo ?? ''} maxLength={80} dir="ltr" className="text-start" /></Field>
          <Field label={d.note} optional={d.optional}><Textarea name="note" defaultValue={cert.note ?? ''} maxLength={2000} className="min-h-20" /></Field>
        </>
      )}
      <div className="flex items-center gap-3">
        <SubmitButton pending={pending} variant="outline" size="sm" icon="check">{d.save}</SubmitButton>
        {state?.ok && <span className="text-sm text-muted">{state.ok}</span>}
      </div>
      <Result state={state} />
    </form>
  );
}

/** Status change. Moving to "submitted" shows the confirmation tick; the server refuses it without the declared values. */
export function AcdMoveForm({ locale, id, targets }: { locale: string; id: string; targets: AcdStatus[] }) {
  const d = acdDict(locale);
  const [state, onSubmit, pending] = useFormAction<AcdState>(acdMoveAction, null);
  const [to, setTo] = useState<string>(targets[0] ?? '');
  if (!targets.length) return null;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={id} />
      <Field label={d.moveTo}>
        <Select name="to" value={to} onChange={(e) => setTo(e.target.value)}>{targets.map((s) => <option key={s} value={s}>{d.statuses[s]}</option>)}</Select>
      </Field>
      {to === 'submitted' && <Checkbox name="confirm" value="1" label={d.confirm} className="items-start leading-relaxed" />}
      <div><SubmitButton pending={pending} variant="accent" size="sm" icon="check">{d.update}</SubmitButton></div>
      <Result state={state} />
    </form>
  );
}

/** Attach the certificate or supporting documents: the files upload to the order first, then this links them to the certificate. */
export function AcdFilesForm({ locale, id, orderId }: { locale: string; id: string; orderId: string }) {
  const d = acdDict(locale);
  const [state, onSubmit, pending] = useFormAction<AcdState>(acdFilesAction, null);
  // a new upload box after each save, so the saved files are not posted twice
  const [round, setRound] = useState(0);
  const [seen, setSeen] = useState<AcdState>(null);
  if (state !== seen) { setSeen(state); if (state?.ok) setRound((n) => n + 1); }
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={id} />
      <Select name="role" defaultValue="support" aria-label={d.addFiles}>
        <option value="support">{d.supportFiles}</option>
        <option value="certificate">{d.certificateFiles}</option>
      </Select>
      <FileUpload key={round} name="files" kind="acd" orderId={orderId} internal locale={locale} compact />
      <div><SubmitButton pending={pending} variant="outline" size="sm" icon="upload">{d.addFiles}</SubmitButton></div>
      <Result state={state} />
    </form>
  );
}

/** The customer who obtains the certificate themself uploads it: the file uploads to the order first, then this links it to the certificate. */
export function AcdCustomerFilesForm({ locale, orderId }: { locale: string; orderId: string }) {
  const d = acdDict(locale);
  const [state, onSubmit, pending] = useFormAction<AcdState>(acdCustomerFilesAction, null);
  const [round, setRound] = useState(0);
  const [seen, setSeen] = useState<AcdState>(null);
  if (state !== seen) { setSeen(state); if (state?.ok) setRound((n) => n + 1); }
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="orderId" value={orderId} />
      <p className="text-sm text-ink">{d.uploadCertificate}</p>
      <FileUpload key={round} name="files" kind="acd" orderId={orderId} locale={locale} compact accept=".pdf,.jpg,.jpeg,.png,.webp,.heic" />
      <div className="flex items-center gap-3">
        <SubmitButton pending={pending} variant="accent" size="sm" icon="upload">{d.save}</SubmitButton>
        {state?.ok && <span className="text-sm text-muted">{state.ok}</span>}
      </div>
      <Result state={state} />
    </form>
  );
}

/** Management only: reopen an approved certificate. */
export function AcdUnlockForm({ locale, id }: { locale: string; id: string }) {
  const d = acdDict(locale);
  const [state, onSubmit, pending] = useFormAction<AcdState>(acdUnlockAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={id} />
      <div><SubmitButton pending={pending} variant="outline" size="sm" icon="lock">{d.unlock}</SubmitButton></div>
      <Result state={state} />
    </form>
  );
}
