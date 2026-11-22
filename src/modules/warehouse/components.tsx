'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { fill } from '@/lib/i18n';
import { Alert, ButtonLink, Choice, Field, FormSection, Input, Textarea, cx } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { FileUpload } from '@/ui/upload';
import { dict } from './i18n';
import { recordReceiptAction, type ReceiptFormState } from './staff-actions';
import { RECEIPT_CONDITIONS } from './schema';

const num = 'text-start tabular-nums';

/** Staff form: goods received for one (already chosen) customer. Fields reset after each successful save. */
export function ReceiptForm({ locale, customerId }: { locale: string; customerId: string }) {
  const t = dict(locale);
  const s = t.staff;
  const [state, onSubmit, pending] = useFormAction<ReceiptFormState>(recordReceiptAction, null);
  const err = (f: string) => state?.fields?.[f];
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="customerId" value={customerId} />
      {state?.error && <Alert>{state.error}</Alert>}
      {state?.ok && <Alert tone="success">{state.ok}</Alert>}
      <div key={state?.ok ?? 'form'} className="flex flex-col gap-6">
        <div className="grid gap-5 md:grid-cols-2">
          <Field label={s.supplierName}><Input name="supplierName" maxLength={200} /></Field>
          <Field label={s.courierTrackingNo}><Input name="courierTrackingNo" maxLength={80} dir="ltr" className="text-start" /></Field>
          <Field label={s.description} className="md:col-span-2"><Textarea name="description" maxLength={2000} /></Field>
        </div>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
          <Field label={s.cartons} error={err('cartons')}>
            <Input name="cartons" type="number" inputMode="numeric" min={1} defaultValue={1} dir="ltr" className={num} aria-invalid={!!err('cartons')} />
          </Field>
          <Field label={s.weightKg} error={err('weightKg')}><Input name="weightKg" type="number" inputMode="decimal" min={0} step="0.01" dir="ltr" className={num} /></Field>
          <Field label={s.cbm} error={err('cbm')}><Input name="cbm" type="number" inputMode="decimal" min={0} step="0.001" dir="ltr" className={num} /></Field>
        </div>
        <FormSection title={s.condition}>
          <Choice name="condition" defaultValue="ok" cols={3} options={RECEIPT_CONDITIONS.map((c) => ({ value: c, label: t.condition[c], icon: c === 'ok' ? 'check' : 'warning' }))} />
        </FormSection>
        <Field label={s.notes}><Textarea name="notes" maxLength={2000} /></Field>
        <div className="flex flex-col gap-2">
          <span className="text-sm text-ink">{s.photos}</span>
          <FileUpload name="photos" kind="product" customerId={customerId} locale={locale} accept=".jpg,.jpeg,.png,.webp,.heic,.pdf" />
        </div>
      </div>
      <div className="flex justify-end">
        <SubmitButton variant="accent" icon="check" pending={pending}>{s.save}</SubmitButton>
      </div>
    </form>
  );
}

export type SelectableReceipt = { id: string; cartons: number; card: ReactNode };

/** Customer page: in-stock receipts with checkboxes and the "ship selected" action. */
export function ReceiptPicker({ locale, receipts }: { locale: string; receipts: SelectableReceipt[] }) {
  const t = dict(locale);
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const all = picked.length === receipts.length;
  const href = `/${locale}/orders/new/shipping?receipts=${picked.join(',')}`;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" className="size-4 accent-primary" checked={all} onChange={() => setPicked(all ? [] : receipts.map((r) => r.id))} />
          {t.selectAll}
        </label>
        <p className="text-sm text-muted">{picked.length ? fill(t.selected, { n: picked.length }) : t.selectHint}</p>
      </div>
      <ul className="flex flex-col gap-3">
        {receipts.map((r) => (
          <li key={r.id}>
            <label className={cx('flex cursor-pointer items-start gap-4 rounded-xs border p-4 transition-colors', picked.includes(r.id) ? 'border-primary bg-tint' : 'border-transparent bg-bg hover:bg-tint')}>
              <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" checked={picked.includes(r.id)} onChange={() => toggle(r.id)} aria-label={t.select} />
              <div className="min-w-0 flex-1">{r.card}</div>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex justify-end">
        {picked.length
          ? <ButtonLink href={href} variant="accent" icon="ship">{t.shipSelected}</ButtonLink>
          : <span className="inline-flex h-12 items-center rounded-xs bg-bg px-5 text-sm text-muted" aria-disabled>{t.shipSelected}</span>}
      </div>
    </div>
  );
}

/** Small link used on the shipping form to go back to the warehouse page. */
export function ChangeSelection({ locale }: { locale: string }) {
  return <Link href={`/${locale}/warehouse`} className="text-sm text-primary hover:text-accent-text">{dict(locale).onRequest.change}</Link>;
}
