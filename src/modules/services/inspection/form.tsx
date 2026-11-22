'use client';

import { useState } from 'react';
import { FormFooter, Group } from '@/modules/orders/form-bits';
import { Alert, Card, Choice, Field, FormSection, Input, Select, Textarea } from '@/ui';
import { useFormAction } from '@/ui/client';
import { FileUpload } from '@/ui/upload';
import type { RefCity } from '../types';
import { createInspectionAction, type InspectionFormState } from './actions';
import { dict } from './i18n';
import { INSPECTION_CHECKS, INSPECTION_TYPES } from './schema';

export function InspectionRequestForm({ locale, cities }: { locale: string; cities: RefCity[] }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<InspectionFormState>(createInspectionAction, null);
  const [key] = useState(() => crypto.randomUUID());
  const err = (f: string) => state?.fields?.[f];
  const cn = cities.filter((c) => c.country === 'CN');
  const name = (c: RefCity) => (locale === 'en' ? c.nameEn : c.nameAr);

  return (
    <form onSubmit={onSubmit} noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="idempotencyKey" value={key} />
      <Card className="flex flex-col gap-10">
        <p className="text-[15px] leading-relaxed text-body">{t.intro}</p>
        {state?.error && <Alert>{state.error}</Alert>}

        <FormSection title={`01 · ${t.s1}`}>
          <Field label={t.products} hint={t.productsHint} error={err('products')}>
            <Textarea name="products" maxLength={2000} aria-invalid={!!err('products')} />
          </Field>
          <Field label={t.quantity} hint={t.quantityHint} error={err('quantity')} className="md:max-w-xs">
            <Input name="quantity" type="number" min={1} step="1" aria-invalid={!!err('quantity')} />
          </Field>
        </FormSection>

        <FormSection title={`02 · ${t.s2}`}>
          <div className="grid gap-5 md:grid-cols-2">
            <Field label={t.supplierName} error={err('supplierName')}>
              <Input name="supplierName" maxLength={200} aria-invalid={!!err('supplierName')} />
            </Field>
            <Field label={t.supplierContact} error={err('supplierContact')}>
              <Input name="supplierContact" dir="ltr" className="text-start" maxLength={200} aria-invalid={!!err('supplierContact')} />
            </Field>
            <Field label={t.supplierCity} error={err('supplierCityId')}>
              <Select name="supplierCityId" defaultValue="" aria-invalid={!!err('supplierCityId')}>
                <option value="">{t.choose}</option>
                {cn.map((c) => <option key={c.id} value={c.id}>{name(c)}</option>)}
              </Select>
            </Field>
            <Field label={t.poRef} hint={t.poRefHint} optional={t.optional}>
              <Input name="poRef" dir="ltr" className="text-start" maxLength={80} />
            </Field>
          </div>
        </FormSection>

        <FormSection title={`03 · ${t.s3}`}>
          <Group label={t.type} error={err('inspectionType')}>
            <Choice name="inspectionType" cols={3} options={INSPECTION_TYPES.map((v) => ({ value: v, label: t.types[v], hint: t.typeHints[v], icon: v === 'loading' ? 'container' : v === 'during_production' ? 'factory' : 'inspection' }))} />
          </Group>
          <Group label={t.checks} hint={t.checksHint} error={err('checks')}>
            <div className="grid gap-2 sm:grid-cols-2">
              {INSPECTION_CHECKS.map((c) => (
                <label key={c} className="flex cursor-pointer items-start gap-3 rounded-xs border border-transparent bg-bg p-4 text-[15px] text-ink transition-colors hover:bg-tint has-[:checked]:border-primary has-[:checked]:bg-tint">
                  <input type="checkbox" name="checks" value={c} className="mt-1 size-4 shrink-0 accent-primary" />
                  <span>{t.checkLabels[c]}</span>
                </label>
              ))}
            </div>
          </Group>
          <Field label={t.readyDate} hint={t.readyDateHint} error={err('readyDate')} className="md:max-w-xs">
            <Input name="readyDate" type="date" dir="ltr" className="text-start" aria-invalid={!!err('readyDate')} />
          </Field>
        </FormSection>

        <FormSection title={`04 · ${t.s4}`}>
          <Group label={t.files} hint={t.filesHint}>
            <FileUpload name="files" kind="other" locale={locale} />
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
