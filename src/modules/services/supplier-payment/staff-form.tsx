'use client';

import { useState } from 'react';
import { Group } from '@/modules/orders/form-bits';
import { Alert, Button, Choice, Field, Input, Select } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { FileUpload } from '@/ui/upload';
import { recordSupplierPaymentAction, type SupplierPaymentFormState } from './actions';
import { dict } from './i18n';
import { PAY_CURRENCIES, PAY_STATUSES } from './schema';

/** Staff: record a payment to the supplier. After saving, "record another" starts a clean form. */
export function SupplierPaymentRecordForm(p: { locale: string; orderId: string; today: string; defaultAmount?: string; defaultCurrency?: string }) {
  const [n, setN] = useState(0);
  return <RecordForm key={n} {...p} onAgain={() => setN((x) => x + 1)} />;
}

function RecordForm({ locale, orderId, today, defaultAmount, defaultCurrency, onAgain }: { locale: string; orderId: string; today: string; defaultAmount?: string; defaultCurrency?: string; onAgain: () => void }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<SupplierPaymentFormState>(recordSupplierPaymentAction, null);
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
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="grid grid-cols-[1fr_7rem] gap-3">
          <Field label={t.amount} error={err('amount')}>
            <Input name="amount" type="number" min={0} step="0.01" defaultValue={defaultAmount} aria-invalid={!!err('amount')} />
          </Field>
          <Field label={t.currency} error={err('currency')}>
            <Select name="currency" defaultValue={defaultCurrency ?? 'CNY'} dir="ltr">{PAY_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
          </Field>
        </div>
        <Field label={t.rate} hint={t.rateHint} optional={t.optional} error={err('rate')}>
          <Input name="rate" type="number" min={0} step="0.000001" aria-invalid={!!err('rate')} />
        </Field>
        <Field label={t.reference} optional={t.optional}>
          <Input name="reference" dir="ltr" className="text-start" maxLength={120} />
        </Field>
        <Field label={t.paidAt} error={err('paidAt')}>
          <Input name="paidAt" type="date" max={today} defaultValue={today} dir="ltr" className="text-start" aria-invalid={!!err('paidAt')} />
        </Field>
      </div>
      <Group label={t.status} error={err('status')}>
        <Choice name="status" cols={2} defaultValue="paid" options={PAY_STATUSES.map((s) => ({ value: s, label: t.statuses[s] }))} />
      </Group>
      <Group label={t.receipt} hint={t.receiptHint}>
        <FileUpload name="receipts" kind="receipt" orderId={orderId} locale={locale} accept=".pdf,.jpg,.jpeg,.png,.webp,.heic" />
      </Group>
      <div><SubmitButton pending={pending} icon="check">{t.save}</SubmitButton></div>
    </form>
  );
}
