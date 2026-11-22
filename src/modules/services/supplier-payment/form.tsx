'use client';

import { useState } from 'react';
import { FormFooter, Group, PickChoice } from '@/modules/orders/form-bits';
import { Alert, Card, Field, FormSection, Input, Select, Textarea } from '@/ui';
import { useFormAction } from '@/ui/client';
import { FileUpload } from '@/ui/upload';
import { createSupplierPaymentAction, type SupplierPaymentFormState } from './actions';
import { dict } from './i18n';
import { PAY_CURRENCIES, PAY_METHODS } from './schema';

const ltr = 'text-start';

export function SupplierPaymentRequestForm({ locale }: { locale: string }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<SupplierPaymentFormState>(createSupplierPaymentAction, null);
  const [key] = useState(() => crypto.randomUUID());
  const [method, setMethod] = useState<string>();
  const err = (f: string) => state?.fields?.[f];

  return (
    <form onSubmit={onSubmit} noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="idempotencyKey" value={key} />
      <Card className="flex flex-col gap-10">
        <p className="text-[15px] leading-relaxed text-body">{t.intro}</p>
        {state?.error && <Alert>{state.error}</Alert>}

        <FormSection title={`01 · ${t.s1}`}>
          <Field label={t.beneficiary} hint={t.beneficiaryHint} error={err('beneficiary')} className="md:max-w-xl">
            <Input name="beneficiary" maxLength={200} aria-invalid={!!err('beneficiary')} />
          </Field>
        </FormSection>

        <FormSection title={`02 · ${t.s2}`}>
          <Group label={t.method} error={err('method')}>
            <PickChoice name="method" value={method} onPick={setMethod} cols={3} options={PAY_METHODS.map((m) => ({ value: m, label: t.methods[m], hint: t.methodHints[m], icon: m === 'bank' ? 'card' : 'phone' }))} />
          </Group>
          {method === 'bank' && (
            <div className="grid gap-5 md:grid-cols-2">
              <Field label={t.bankName} error={err('bankName')}>
                <Input name="bankName" maxLength={200} aria-invalid={!!err('bankName')} />
              </Field>
              <Field label={t.accountNo} error={err('accountNo')}>
                <Input name="accountNo" dir="ltr" className={ltr} maxLength={60} autoComplete="off" aria-invalid={!!err('accountNo')} />
              </Field>
              <Field label={t.swift} hint={t.swiftHint} error={err('swift')}>
                <Input name="swift" dir="ltr" className={`${ltr} uppercase`} maxLength={11} autoComplete="off" aria-invalid={!!err('swift')} />
              </Field>
              <Field label={t.bankAddress} optional={t.optional}>
                <Input name="bankAddress" maxLength={500} />
              </Field>
            </div>
          )}
          {(method === 'alipay' || method === 'wechat') && (
            <Field label={t.walletId} hint={t.walletHint} error={err('walletId')} className="md:max-w-xl">
              <Input name="walletId" dir="ltr" className={ltr} maxLength={120} autoComplete="off" aria-invalid={!!err('walletId')} />
            </Field>
          )}
        </FormSection>

        <FormSection title={`03 · ${t.s3}`}>
          <div className="grid grid-cols-[1fr_8rem] gap-3 md:max-w-md">
            <Field label={t.amount} error={err('amount')}>
              <Input name="amount" type="number" min={0} step="0.01" aria-invalid={!!err('amount')} />
            </Field>
            <Field label={t.currency}>
              <Select name="currency" defaultValue="CNY" dir="ltr">{PAY_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
            </Field>
          </div>
          <Field label={t.purpose} hint={t.purposeHint} error={err('purpose')}>
            <Textarea name="purpose" maxLength={2000} aria-invalid={!!err('purpose')} />
          </Field>
          <Field label={t.dueDate} optional={t.optional} error={err('dueDate')} className="md:max-w-xs">
            <Input name="dueDate" type="date" dir="ltr" className={ltr} aria-invalid={!!err('dueDate')} />
          </Field>
        </FormSection>

        <FormSection title={`04 · ${t.s4}`}>
          <Group label={t.invoice} hint={t.invoiceHint} error={err('invoiceFiles')}>
            <FileUpload name="invoiceFiles" kind="supplier_invoice" locale={locale} />
          </Group>
        </FormSection>

        <FormSection title={`05 · ${t.s5}`}>
          <Field label={t.notes} optional={t.optional}><Textarea name="notes" maxLength={2000} /></Field>
          <FormFooter locale={locale} pending={pending} errors={state?.fields} />
        </FormSection>
      </Card>
    </form>
  );
}
