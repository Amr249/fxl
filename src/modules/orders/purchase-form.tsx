'use client';

import { useState } from 'react';
import { fill, type Dict } from '@/lib/i18n';
import { Alert, Button, Card, Checkbox, Field, FormSection, IconButton, Input, Select, Textarea } from '@/ui';
import { useFormAction } from '@/ui/client';
import { FileUpload, type Uploaded } from '@/ui/upload';
import { createPurchaseAction, type FormState } from './actions';
import { FormFooter, Group, type StaffMode } from './form-bits';
import { dict } from './i18n';
import { DEST_COUNTRIES, type DestCountry } from '@/lib/countries';
import { CURRENCIES } from './schema';
import { CityOptions, type Address, type City } from './shipping-form';

type Row = { key: string; name: string; description: string; productUrl: string; qty: string; targetPrice: string; image?: Uploaded };
const blank = (): Row => ({ key: crypto.randomUUID(), name: '', description: '', productUrl: '', qty: '1', targetPrice: '' });
const MAX = 20;

export function PurchaseForm({ t, locale, cities, addresses, staff }: { t: Dict; locale: string; cities: City[]; addresses: Address[]; staff?: StaffMode }) {
  const p = dict(locale).purchase;
  const [state, onSubmit, pending] = useFormAction<FormState>(staff?.action ?? createPurchaseAction, null);
  const [key] = useState(() => crypto.randomUUID());
  const [rows, setRows] = useState<Row[]>(() => [blank()]);
  const def = addresses.find((a) => a.isDefault);
  const [country, setCountry] = useState<DestCountry>((DEST_COUNTRIES as readonly string[]).includes(def?.country ?? '') ? (def!.country as DestCountry) : 'SA');
  const [ship, setShip] = useState(true);
  const err = (f: string) => state?.fields?.[f];
  const set = (k: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === k ? { ...r, ...patch } : r)));
  const payload = rows.map((r) => ({ name: r.name, description: r.description, productUrl: r.productUrl, qty: r.qty || '1', targetPrice: r.targetPrice, imageFileId: r.image?.id ?? '' }));

  return (
    <form onSubmit={onSubmit} noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="idempotencyKey" value={key} />
      <input type="hidden" name="items" value={JSON.stringify(payload)} />
      <Card className="flex flex-col gap-10">
        {state?.error && <Alert>{state.error}</Alert>}

        <FormSection title={`01 · ${p.products}`}>
          {err('items') && <p className="text-xs text-accent-text">{err('items')}</p>}
          <ol className="flex flex-col gap-3">
            {rows.map((r, i) => (
              <li key={r.key} className="flex flex-col gap-4 rounded-xs bg-bg p-4 sm:p-5">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[15px] text-ink">{fill(p.product, { n: i + 1 })}</p>
                  {rows.length > 1 && <IconButton name="close" label={p.removeProduct} tone="plain" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} />}
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <Field label={p.name} error={err(`items.${i}.name`)}>
                    <Input value={r.name} onChange={(e) => set(r.key, { name: e.target.value })} maxLength={200} className="bg-white" aria-invalid={!!err(`items.${i}.name`)} />
                  </Field>
                  <Field label={p.url} hint={p.urlHint} error={err(`items.${i}.productUrl`)}>
                    <Input value={r.productUrl} onChange={(e) => set(r.key, { productUrl: e.target.value })} type="url" inputMode="url" dir="ltr" placeholder="https://detail.1688.com/…" maxLength={1000}
                      className="bg-white text-start" aria-invalid={!!err(`items.${i}.productUrl`)} />
                  </Field>
                  <Field label={p.description} hint={p.descriptionHint} optional={t.common.optional} className="md:col-span-2">
                    <Textarea value={r.description} onChange={(e) => set(r.key, { description: e.target.value })} maxLength={1000} className="min-h-20 bg-white" />
                  </Field>
                  <div className="grid grid-cols-2 gap-4">
                    <Field label={p.qty}>
                      <Input value={r.qty} onChange={(e) => set(r.key, { qty: e.target.value })} type="number" inputMode="numeric" min={1} dir="ltr" className="bg-white text-start" />
                    </Field>
                    <Field label={p.targetPrice} optional={t.common.optional}>
                      <Input value={r.targetPrice} onChange={(e) => set(r.key, { targetPrice: e.target.value })} type="number" inputMode="decimal" min={0} step="0.01" dir="ltr" className="bg-white text-start" />
                    </Field>
                  </div>
                  <Group label={`${p.image} (${t.common.optional})`}>
                    <FileUpload name="_productImage" kind="product" locale={locale} customerId={staff?.customerId} multiple={false} compact accept=".jpg,.jpeg,.png,.webp,.heic"
                      initial={r.image ? [r.image] : []} onChange={(f) => set(r.key, { image: f[0] })} />
                  </Group>
                </div>
              </li>
            ))}
          </ol>
          {rows.length < MAX && (
            <div><Button type="button" variant="outline" size="sm" icon="plus" onClick={() => setRows((rs) => [...rs, blank()])}>{p.addProduct}</Button></div>
          )}
        </FormSection>

        <FormSection title={`02 · ${p.budget}`}>
          <div className="grid gap-5 md:grid-cols-2">
            <div className="grid grid-cols-[1fr_8rem] gap-3">
              <Field label={p.budgetLabel} optional={t.common.optional} error={err('budget')}>
                <Input name="budget" type="number" inputMode="decimal" min={0} step="0.01" dir="ltr" className="text-start" />
              </Field>
              <Field label={p.currency}>
                <Select name="currency" defaultValue="USD" dir="ltr">{CURRENCIES.map((k) => <option key={k} value={k}>{k}</option>)}</Select>
              </Field>
            </div>
            <div className="hidden md:block" />
            <Field label={p.destCountry}>
              <Select name="destCountry" value={country} onChange={(e) => setCountry(e.target.value as DestCountry)}>
                {DEST_COUNTRIES.map((k) => <option key={k} value={k}>{(t.countries as Record<string, string>)[k] ?? k}</option>)}
              </Select>
            </Field>
            <Field label={p.destCity} error={err('destCityId')} optional={ship ? undefined : t.common.optional}>
              <Select key={country} name="destCityId" defaultValue={def?.country === country && def.cityId ? String(def.cityId) : ''} aria-invalid={!!err('destCityId')}>
                <option value="">{t.common.choose}</option>
                <CityOptions cities={cities.filter((c) => c.country === country)} locale={locale} />
              </Select>
            </Field>
          </div>
        </FormSection>

        <FormSection title={`03 · ${p.options}`}>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="flex flex-col gap-1 rounded-xs bg-bg p-4">
              <Checkbox name="needShipping" label={p.needShipping} checked={ship} onChange={(e) => setShip(e.target.checked)} />
              <p className="ps-6 text-xs leading-relaxed text-muted">{p.needShippingHint}</p>
            </div>
            <div className="flex flex-col gap-1 rounded-xs bg-bg p-4">
              <Checkbox name="inspection" label={p.inspection} />
              <p className="ps-6 text-xs leading-relaxed text-muted">{p.inspectionHint}</p>
            </div>
          </div>
        </FormSection>

        <FormSection title={`04 · ${p.notes}`}>
          <Field label={p.notesLabel} optional={t.common.optional}><Textarea name="notes" maxLength={2000} /></Field>
          <FormFooter locale={locale} pending={pending} errors={state?.fields} staff={staff} />
        </FormSection>
      </Card>
    </form>
  );
}
