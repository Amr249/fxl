'use client';

import { useState } from 'react';
import { TRANSPORT_COUNTRIES, type TransportCountry } from '@/lib/countries';
import type { Dict } from '@/lib/i18n';
import { Alert, Card, Field, FormSection, Input, Select, Textarea, type IconName } from '@/ui';
import { useFormAction } from '@/ui/client';
import { createTransportAction, type FormState } from './actions';
import { FormFooter, Group, PickChoice, type StaffMode } from './form-bits';
import { dict } from './i18n';
import { CityOptions, type Address, type City } from './shipping-form';

const VEHICLE_ICON: Record<string, IconName> = { van: 'car', pickup: 'car', truck: 'truck', trailer: 'container' };

export function TransportForm({ t, locale, cities, addresses, staff }: { t: Dict; locale: string; cities: City[]; addresses: Address[]; staff?: StaffMode }) {
  const r = dict(locale).transport;
  const [state, onSubmit, pending] = useFormAction<FormState>(staff?.action ?? createTransportAction, null);
  const [key] = useState(() => crypto.randomUUID());
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const def = addresses.find((a) => a.isDefault);
  const [country, setCountry] = useState<TransportCountry>(TRANSPORT_COUNTRIES.find((k) => k === def?.country) ?? 'SA');
  const [drop, setDrop] = useState('');
  const err = (f: string) => state?.fields?.[f];
  const list = cities.filter((c) => c.country === country);
  const myAddresses = addresses.filter((a) => a.country === country);
  const vehicles = (['van', 'pickup', 'truck', 'trailer'] as const).map((v) => ({
    value: v, icon: VEHICLE_ICON[v], label: r[v], hint: { van: r.vanHint, pickup: r.pickupHint2, truck: r.truckHint, trailer: r.trailerHint }[v],
  }));

  return (
    <form onSubmit={onSubmit} noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="idempotencyKey" value={key} />
      <Card className="flex flex-col gap-10">
        {state?.error && <Alert>{state.error}</Alert>}

        <FormSection title={`01 · ${r.route}`}>
          <div className="grid gap-5 md:grid-cols-2">
            <Field label={r.country} className="md:col-span-2 md:max-w-sm">
              <Select name="country" value={country} onChange={(e) => { setCountry(e.target.value as TransportCountry); setDrop(''); }}>
                {TRANSPORT_COUNTRIES.map((k) => <option key={k} value={k}>{t.countries[k]}</option>)}
              </Select>
            </Field>
            <Field label={r.fromCity} error={err('fromCityId')}>
              <Select key={`f-${country}`} name="fromCityId" defaultValue="" aria-invalid={!!err('fromCityId')}>
                <option value="">{t.common.choose}</option>
                <CityOptions cities={list} locale={locale} />
              </Select>
            </Field>
            <Field label={r.toCity} error={err('toCityId')}>
              <Select key={`t-${country}`} name="toCityId" defaultValue="" aria-invalid={!!err('toCityId')}>
                <option value="">{t.common.choose}</option>
                <CityOptions cities={list} locale={locale} />
              </Select>
            </Field>
            <Field label={r.pickupAddress} hint={r.pickupHint} error={err('pickupAddress')}>
              <Textarea name="pickupAddress" maxLength={2000} className="min-h-24" aria-invalid={!!err('pickupAddress')} />
            </Field>
            <div className="flex flex-col gap-4">
              {!!myAddresses.length && (
                <Field label={`${r.dropoff} · ${r.dropoffSaved}`}>
                  <Select name="dropoffAddressId" value={drop} onChange={(e) => setDrop(e.target.value)}>
                    <option value="">{r.dropoffNone}</option>
                    {myAddresses.map((a) => <option key={a.id} value={a.id}>{a.label || a.recipientName}</option>)}
                  </Select>
                </Field>
              )}
              {!drop && (
                <Field label={myAddresses.length ? r.dropoffText : r.dropoff} error={err('dropoffText')}>
                  <Textarea name="dropoffText" maxLength={2000} className="min-h-24" aria-invalid={!!err('dropoffText')} />
                </Field>
              )}
            </div>
          </div>
        </FormSection>

        <FormSection title={`02 · ${r.cargo}`}>
          <Group label={r.vehicle} error={err('vehicleType')}>
            <PickChoice name="vehicleType" options={vehicles} cols={4} />
          </Group>
          <Field label={r.cargoDescription} error={err('cargoDescription')}>
            <Textarea name="cargoDescription" maxLength={2000} aria-invalid={!!err('cargoDescription')} />
          </Field>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Field label={r.pieces} optional={t.common.optional} error={err('pieces')}>
              <Input name="pieces" type="number" inputMode="numeric" min={1} dir="ltr" className="text-start" />
            </Field>
            <Field label={r.weight} optional={t.common.optional} error={err('weightKg')}>
              <Input name="weightKg" type="number" inputMode="decimal" min={0} step="0.1" dir="ltr" className="text-start" />
            </Field>
            <Field label={r.cbm} optional={t.common.optional} error={err('cbm')}>
              <Input name="cbm" type="number" inputMode="decimal" min={0} step="0.001" dir="ltr" className="text-start" />
            </Field>
            <Field label={r.pickupDate} error={err('pickupDate')}>
              <Input name="pickupDate" type="date" min={today} dir="ltr" className="text-start" aria-invalid={!!err('pickupDate')} />
            </Field>
          </div>
        </FormSection>

        <FormSection title={`03 · ${r.notes}`}>
          <Field label={r.notesLabel} optional={t.common.optional}><Textarea name="notes" maxLength={2000} /></Field>
          <FormFooter locale={locale} pending={pending} errors={state?.fields} staff={staff} />
        </FormSection>
      </Card>
    </form>
  );
}
