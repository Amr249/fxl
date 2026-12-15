'use client';

import { useState } from 'react';
import { FormFooter, Group } from '@/modules/orders/form-bits';
import { Alert, Card, Field, FormSection, Input, Textarea } from '@/ui';
import { useFormAction } from '@/ui/client';
import { FileUpload } from '@/ui/upload';
import { createSupplierPaymentAction, type SupplierPaymentFormState } from './actions';
import { dict } from './i18n';
import { BeneficiaryField, PayAmountFields, PayMethodFields } from './payee-fields';

const ltr = 'text-start';

export function SupplierPaymentRequestForm({ locale }: { locale: string }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<SupplierPaymentFormState>(createSupplierPaymentAction, null);
  const [key] = useState(() => crypto.randomUUID());
  const err = (f: string) => state?.fields?.[f];

  return (
    <form onSubmit={onSubmit} noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="idempotencyKey" value={key} />
      <Card className="flex flex-col gap-10">
        <p className="text-[15px] leading-relaxed text-body">{t.intro}</p>
        {state?.error && <Alert>{state.error}</Alert>}

        <FormSection title={`01 · ${t.s1}`}>
          <BeneficiaryField locale={locale} err={err} />
        </FormSection>

        <FormSection title={`02 · ${t.s2}`}>
          <PayMethodFields locale={locale} err={err} />
        </FormSection>

        <FormSection title={`03 · ${t.s3}`}>
          <PayAmountFields locale={locale} err={err} />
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
