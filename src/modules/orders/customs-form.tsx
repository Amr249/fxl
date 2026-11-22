'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { Dict } from '@/lib/i18n';
import { Alert, Card, Field, FormSection, Input, Select, Textarea } from '@/ui';
import { useFormAction } from '@/ui/client';
import { FileUpload } from '@/ui/upload';
import { createCustomsAction, type FormState } from './actions';
import { FormFooter, Group, PickChoice } from './form-bits';
import { dict } from './i18n';
import { HOME_COUNTRIES } from '@/lib/countries';
import { CURRENCIES } from './schema';
import { placeName, type Address, type Port } from './shipping-form';

const KINDS: Record<string, string[]> = { sea: ['sea', 'dry'], air: ['air'], land: ['dry'] };

export function CustomsForm({ t, locale, ports, addresses, company }: { t: Dict; locale: string; ports: Port[]; addresses: Address[]; company?: string | null }) {
  const c = dict(locale).customs;
  const m = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(createCustomsAction, null);
  const [key] = useState(() => crypto.randomUUID());
  const [country, setCountry] = useState<(typeof HOME_COUNTRIES)[number]>('SA');
  const [mode, setMode] = useState<string>();
  const [delivery, setDelivery] = useState('no');
  const err = (f: string) => state?.fields?.[f];
  const name = placeName(locale);
  const entry = mode ? ports.filter((p) => p.country === country && KINDS[mode].includes(p.kind)) : [];
  const myAddresses = addresses.filter((a) => a.country === country);
  const defAddress = myAddresses.find((a) => a.isDefault)?.id ?? '';

  return (
    <form onSubmit={onSubmit} noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="idempotencyKey" value={key} />
      <Card className="flex flex-col gap-10">
        {state?.error && <Alert>{state.error}</Alert>}

        <FormSection title={`01 · ${c.importer}`}>
          <div className="grid gap-5 md:grid-cols-2">
            <Field label={c.commercialName} hint={c.commercialNameHint} error={err('commercialName')} className="md:col-span-2">
              <Input name="commercialName" defaultValue={company ?? ''} maxLength={200} aria-invalid={!!err('commercialName')} />
            </Field>
            <Field label={c.crNumber} error={err('crNumber')}>
              <Input name="crNumber" inputMode="numeric" dir="ltr" className="text-start" maxLength={30} aria-invalid={!!err('crNumber')} />
            </Field>
            <Field label={c.taxNumber} hint={c.taxHint} optional={t.common.optional} error={err('taxNumber')}>
              <Input name="taxNumber" inputMode="numeric" dir="ltr" className="text-start" maxLength={30} aria-invalid={!!err('taxNumber')} />
            </Field>
          </div>
        </FormSection>

        <FormSection title={`02 · ${c.shipment}`}>
          <div className="grid gap-5 md:grid-cols-2">
            <Field label={c.exportCountry}>
              <Select name="exportCountry" defaultValue="CN">
                <option value="CN">{t.countries.CN}</option>
                <option value="AE">{t.countries.AE}</option>
                <option value="OTHER">{t.countries.OTHER}</option>
              </Select>
            </Field>
            <Field label={c.importCountry} hint={c.importHint}>
              <Select name="importCountry" value={country} onChange={(e) => setCountry(e.target.value as (typeof HOME_COUNTRIES)[number])}>
                {HOME_COUNTRIES.map((k) => <option key={k} value={k}>{t.countries[k]}</option>)}
              </Select>
            </Field>
          </div>
          <Group label={c.mode} error={err('mode')}>
            <PickChoice name="mode" value={mode} onPick={setMode} cols={3} options={[
              { value: 'sea', label: m.common.sea, icon: 'ship' },
              { value: 'air', label: m.common.air, icon: 'plane' },
              { value: 'land', label: m.common.land, icon: 'truck' },
            ]} />
          </Group>
          <div className="grid gap-5 md:grid-cols-2">
            {mode && (
              <Field label={c.port} error={err('portId')} hint={entry.length ? undefined : c.noPorts} optional={mode === 'land' ? t.common.optional : undefined}>
                <Select key={`${country}-${mode}`} name="portId" defaultValue="" disabled={!entry.length} aria-invalid={!!err('portId')}>
                  <option value="">{t.common.choose}</option>
                  {entry.map((p) => <option key={p.id} value={p.id}>{name(p)}</option>)}
                </Select>
              </Field>
            )}
            <Field label={c.arrivalDate} error={err('arrivalDate')}>
              <Input name="arrivalDate" type="date" dir="ltr" className="text-start" aria-invalid={!!err('arrivalDate')} />
            </Field>
            <Field label={c.blNo} hint={c.blHint} optional={t.common.optional} className="md:col-span-2">
              <Input name="blNo" dir="ltr" className="text-start" maxLength={60} />
            </Field>
          </div>
        </FormSection>

        <FormSection title={`03 · ${c.goods}`}>
          <Field label={c.goodsDescription} hint={c.goodsHint} error={err('goodsDescription')}>
            <Textarea name="goodsDescription" maxLength={2000} aria-invalid={!!err('goodsDescription')} />
          </Field>
          <div className="grid grid-cols-[1fr_8rem] gap-3 md:max-w-md">
            <Field label={c.goodsValue} error={err('goodsValue')}>
              <Input name="goodsValue" type="number" inputMode="decimal" min={0} step="0.01" dir="ltr" className="text-start" aria-invalid={!!err('goodsValue')} />
            </Field>
            <Field label={c.currency}>
              <Select name="currency" defaultValue="USD" dir="ltr">{CURRENCIES.map((k) => <option key={k} value={k}>{k}</option>)}</Select>
            </Field>
          </div>
        </FormSection>

        <FormSection title={`04 · ${c.docs}`}>
          <div className="grid gap-5 md:grid-cols-2">
            <Group label={c.docInvoice}><FileUpload name="docInvoice" kind="supplier_invoice" locale={locale} compact /></Group>
            <Group label={c.docPacking}><FileUpload name="docPacking" kind="packing" locale={locale} compact /></Group>
            <Group label={c.docBl}><FileUpload name="docBl" kind="bl" locale={locale} compact /></Group>
            <Group label={c.docCert}><FileUpload name="docCert" kind="certificate" locale={locale} compact /></Group>
          </div>
        </FormSection>

        <FormSection title={`05 · ${c.delivery}`}>
          <Group label={c.needsDelivery}>
            <PickChoice name="needsDelivery" value={delivery} onPick={setDelivery} options={[
              { value: 'no', label: c.deliveryNo, icon: 'warehouse' },
              { value: 'yes', label: c.deliveryYes, icon: 'truck' },
            ]} />
          </Group>
          {delivery === 'yes' && (
            <Field label={c.address} error={err('addressId')} className="md:max-w-md">
              <Select key={country} name="addressId" defaultValue={defAddress} aria-invalid={!!err('addressId')}>
                <option value="">{t.common.choose}</option>
                {myAddresses.map((a) => <option key={a.id} value={a.id}>{a.label || a.recipientName}</option>)}
              </Select>
            </Field>
          )}
          {delivery === 'yes' && !myAddresses.length && (
            <p className="text-sm text-body">{c.noAddress} <Link href={`/${locale}/account?tab=addresses`} className="text-primary underline hover:text-accent-text">{c.addAddress}</Link></p>
          )}
        </FormSection>

        <FormSection title={`06 · ${c.notes}`}>
          <Field label={c.notesLabel} optional={t.common.optional}><Textarea name="notes" maxLength={2000} /></Field>
          <FormFooter locale={locale} pending={pending} errors={state?.fields} />
        </FormSection>
      </Card>
    </form>
  );
}
