'use client';

import { useState } from 'react';
import { ChinaCitySelect } from './china-city';
import type { Dict } from '@/lib/i18n';
import Link from '@/ui/link';
import { Alert, Card, Checkbox, Field, FormSection, IconButton, Input, Select, Textarea, cx, Icon } from '@/ui';
import { useFormAction } from '@/ui/client';
import { FileUpload } from '@/ui/upload';
import { createShippingAction, type FormState } from './actions';
import { OrderDocs } from './order-docs';
import { FormFooter, Group, PickChoice, type StaffMode } from './form-bits';
import { dict } from './i18n';
import { DEST_COUNTRIES, type DestCountry } from '@/lib/countries';
import { dict as warehouseDict } from '@/modules/warehouse/i18n';
import { dict as payDict } from '@/modules/services/supplier-payment/i18n';
import { BeneficiaryField, PayAmountFields, PayMethodFields } from '@/modules/services/supplier-payment/payee-fields';
import { CONTAINER_INFO, CONTAINER_TYPES } from './schema';

export type City = { id: number; country: string; region: string | null; regionEn?: string | null; nameAr: string; nameEn: string };
export type Port = { id: number; country: string; kind: string; nameAr: string; nameEn: string };
export type Address = { id: string; label: string | null; country: string; recipientName: string; cityId: number | null; isDefault: boolean };
/** China warehouse receipt picked on the warehouse page (the customer's own, in stock). */
export type ShippingReceipt = { id: string; receiptNo: string; cartons: number; weightKg: string | null; cbm: string | null; supplierName: string | null };
const isDest = (c?: string): c is DestCountry => !!c && (DEST_COUNTRIES as readonly string[]).includes(c);
const n3 = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 3 });

export const placeName = (locale: string) => (r: { nameAr: string; nameEn: string }) => (locale !== 'ar' ? r.nameEn : r.nameAr);

/** Destination cities grouped by region. */
export function CityOptions({ cities, locale }: { cities: City[]; locale: string }) {
  const name = placeName(locale);
  const region = (c: City) => (locale !== 'ar' && c.regionEn) || c.region || '';
  const regions = [...new Set(cities.map(region))];
  if (regions.length === 1) return <>{cities.map((c) => <option key={c.id} value={c.id}>{name(c)}</option>)}</>;
  return (
    <>
      {regions.map((r) => (
        <optgroup key={r} label={r}>
          {cities.filter((c) => region(c) === r).map((c) => <option key={c.id} value={c.id}>{name(c)}</option>)}
        </optgroup>
      ))}
    </>
  );
}

export function ShippingForm({ t, locale, cities, ports, addresses, receipts = [], staff }: { t: Dict; locale: string; cities: City[]; ports: Port[]; addresses: Address[]; receipts?: ShippingReceipt[]; staff?: StaffMode }) {
  const s = t.shipping;
  const m = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(staff?.action ?? createShippingAction, null);
  const [key] = useState(() => crypto.randomUUID());
  const def = addresses.find((a) => a.isDefault);
  const w = warehouseDict(locale);
  const [country, setCountry] = useState<DestCountry>(isDest(def?.country) ? def.country : 'SA');
  const [destCity, setDestCity] = useState<string>(def?.cityId ? String(def.cityId) : '');
  const [addressId, setAddressId] = useState<string>(def?.id ?? '');
  const [mode, setMode] = useState<string>();
  const [seaMethod, setSeaMethod] = useState<string>();
  const [delivery, setDelivery] = useState<string>();
  const [consol, setConsol] = useState(receipts.length ? 'yes' : 'no');
  const [packing, setPacking] = useState<string>();
  const [payFor, setPayFor] = useState('no');
  const pay = payDict(locale);
  const [boxes, setBoxes] = useState<Record<string, number>>({});

  const name = placeName(locale);
  const err = (f: string) => state?.fields?.[f];
  const cn = cities.filter((c) => c.country === 'CN');
  const dest = cities.filter((c) => c.country === country);
  const portKinds = mode === 'air' ? ['air'] : ['sea', 'dry'];
  const arrival = ports.filter((p) => p.country === country && portKinds.includes(p.kind));
  const fcl = mode === 'sea' && seaMethod === 'fcl';
  const lcl = mode === 'sea' && seaMethod === 'lcl'; // a shared container: the packing list is the only document asked for (required-docs.ts)
  const containers = CONTAINER_TYPES.filter((k) => boxes[k] > 0).map((k) => ({ type: k, qty: boxes[k] }));
  const myAddresses = addresses.filter((a) => a.country === country);
  const rTot = receipts.reduce((a, r) => ({ cartons: a.cartons + r.cartons, kg: a.kg + Number(r.weightKg ?? 0), cbm: a.cbm + Number(r.cbm ?? 0) }), { cartons: 0, kg: 0, cbm: 0 });
  const step = (k: string, f: (n: number) => number) => setBoxes((b) => ({ ...b, [k]: Math.min(50, Math.max(0, f(b[k] ?? 0))) }));

  return (
    <form onSubmit={onSubmit} noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="idempotencyKey" value={key} />
      <input type="hidden" name="containers" value={JSON.stringify(fcl ? containers : [])} />
      <input type="hidden" name="receiptIds" value={receipts.map((r) => r.id).join(',')} />
      <Card className="flex flex-col gap-10">
        {state?.error && <Alert>{state.error}</Alert>}

        <FormSection title={`01 · ${m.shipping.route}`}>
          <div className="grid gap-5 md:grid-cols-2">
            <Field label={s.cnCity} hint={s.cnCityHint} error={err('cnCityId')}>
              <ChinaCitySelect cities={cn} locale={locale} defaultValue={receipts.length ? String(cn.find((c) => c.nameEn === 'Guangzhou')?.id ?? '') : ''} invalid={!!err('cnCityId')} />
            </Field>
            <Field label={s.destCountry}>
              <Select name="destCountry" value={country} onChange={(e) => { setCountry(e.target.value as DestCountry); setDestCity(''); setAddressId(''); }}>
                {DEST_COUNTRIES.map((k) => <option key={k} value={k}>{(t.countries as Record<string, string>)[k] ?? k}</option>)}
              </Select>
            </Field>
            <Field label={s.destCity} error={err('destCityId')}>
              <Select name="destCityId" value={destCity} onChange={(e) => setDestCity(e.target.value)} aria-invalid={!!err('destCityId')}>
                <option value="">{t.common.choose}</option>
                <CityOptions cities={dest} locale={locale} />
              </Select>
            </Field>
            <Field label={s.address} hint={myAddresses.length ? undefined : s.noAddress} error={err('addressId')}>
              <Select name="addressId" value={addressId} onChange={(e) => {
                setAddressId(e.target.value);
                const a = addresses.find((x) => x.id === e.target.value);
                if (a?.cityId) setDestCity(String(a.cityId));
              }}>
                <option value="">{s.useCityOnly}</option>
                {myAddresses.map((a) => <option key={a.id} value={a.id}>{a.label || a.recipientName}</option>)}
              </Select>
            </Field>
          </div>

          <Group label={s.mode} error={err('mode')}>
            <PickChoice name="mode" value={mode} onPick={(v) => { setMode(v); setSeaMethod(undefined); setDelivery(undefined); }} options={[
              { value: 'sea', label: s.sea, hint: m.shipping.modeSeaHint, icon: 'ship' },
              { value: 'air', label: s.air, hint: m.shipping.modeAirHint, icon: 'plane' },
            ]} />
          </Group>

          {mode === 'sea' && (
            <Group label={s.seaMethod} error={err('seaMethod')}>
              <PickChoice name="seaMethod" value={seaMethod} onPick={(v) => { setSeaMethod(v); }} options={[
                { value: 'lcl', label: s.lcl, hint: m.shipping.lclHint, icon: 'package' },
                { value: 'fcl', label: s.fcl, hint: m.shipping.fclHint, icon: 'container' },
              ]} />
            </Group>
          )}

          {mode && <p className="text-xs leading-relaxed text-muted">{m.shipping.terms}: {mode === 'air' ? m.shipping.termsAir : m.shipping.termsSea}</p>}

          {fcl && (
            <Group label={s.containers} error={err('containers')}>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {CONTAINER_TYPES.map((k) => (
                  <div key={k} className={cx('flex flex-col gap-4 rounded-xs border p-4 transition-colors', boxes[k] ? 'border-primary bg-tint' : 'border-transparent bg-bg')}>
                    <div className="flex items-start gap-3">
                      <Icon name="container" size={20} className="mt-0.5 text-primary" />
                      <div>
                        <p className="text-[15px] text-ink"><bdi dir="ltr">{k}</bdi></p>
                        <p className="text-xs text-muted">{CONTAINER_INFO[k][locale !== 'ar' ? 'en' : 'ar']} · ≤ <bdi dir="ltr">{CONTAINER_INFO[k].maxKg.toLocaleString('en')} kg</bdi></p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2" dir="ltr">
                      <IconButton name="minus" label="−" tone="plain" disabled={!boxes[k]} onClick={() => step(k, (n) => n - 1)} />
                      <span className="w-8 text-center text-lg tabular-nums text-ink">{boxes[k] ?? 0}</span>
                      <IconButton name="plus" label="+" tone="primary" onClick={() => step(k, (n) => n + 1)} />
                    </div>
                  </div>
                ))}
              </div>
            </Group>
          )}

          {mode && (
            <Group label={s.delivery} error={err('delivery')}>
              <PickChoice key={mode} name="delivery" value={delivery} onPick={setDelivery} options={[
                { value: 'door', label: s.door, icon: 'warehouse' },
                mode === 'air' ? { value: 'airport', label: s.airport, icon: 'plane' } : { value: 'port', label: s.port, icon: 'ship' },
              ]} />
            </Group>
          )}

          {(delivery === 'port' || delivery === 'airport') && (
            <Field label={s.arrivalPort} error={err('portId')} className="md:max-w-md">
              <Select name="portId" defaultValue="" aria-invalid={!!err('portId')}>
                <option value="">{t.common.choose}</option>
                {arrival.map((p) => <option key={p.id} value={p.id}>{name(p)}</option>)}
              </Select>
            </Field>
          )}
        </FormSection>

        <FormSection title={`02 · ${m.shipping.cargo}`}>
          {receipts.length > 0 && (
            <div className="flex flex-col gap-3 rounded-xs bg-tint p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <p className="flex items-center gap-2 text-[15px] text-ink"><Icon name="warehouse" size={18} className="text-primary" />{w.onRequest.title}</p>
                  <p className="text-xs leading-relaxed text-body">{w.onRequest.sub}</p>
                </div>
                <Link href={staff ? `${staff.cancelHref}&type=shipping` : `/${locale}/warehouse`} className="text-sm text-primary hover:text-accent-text">{w.onRequest.change}</Link>
              </div>
              <ul className="flex flex-col gap-1.5">
                {receipts.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xs bg-white px-3 py-2 text-sm">
                    <span className="text-ink"><bdi dir="ltr">{r.receiptNo}</bdi>{r.supplierName && <span className="text-muted"> · <bdi>{r.supplierName}</bdi></span>}</span>
                    <span className="tabular-nums text-body" dir="ltr">{r.cartons} · {r.weightKg ? n3(Number(r.weightKg)) : '—'} kg · {r.cbm ? n3(Number(r.cbm)) : '—'} m³</span>
                  </li>
                ))}
              </ul>
              <p className="text-sm text-ink" dir="ltr"><span className="tabular-nums">{rTot.cartons} {w.totals.cartons} · {n3(rTot.kg)} kg · {n3(rTot.cbm)} m³</span></p>
            </div>
          )}
          <Field label={s.cargo} hint={s.cargoHint}><Textarea name="cargoDescription" maxLength={2000} /></Field>
          <Group label={s.consolidation}>
            <PickChoice name="isConsolidation" value={consol} onPick={setConsol} options={[
              { value: 'no', label: s.single, icon: 'factory' },
              { value: 'yes', label: s.multi, icon: 'warehouse' },
            ]} />
          </Group>
          {consol === 'yes' && <Field label={s.supplierCount} className="max-w-40"><Input name="supplierCount" type="number" inputMode="numeric" min={2} max={30} defaultValue={2} dir="ltr" /></Field>}

        </FormSection>

        <FormSection title={`03 · ${m.customs.docs}`}>
          {lcl ? <Alert tone="info">{m.docs.lclDocsHint}</Alert> : <p className="-mt-2 text-xs text-muted">{m.docs.requiredHint}</p>}
          {!lcl && <OrderDocs locale={locale} country={country} customerId={staff?.customerId} required skipPacking errors={state?.fields} />}

          <Group label={`${s.packing} *`} error={err('packingMethod')}>
            <PickChoice name="packingMethod" value={packing} onPick={setPacking} options={[
              { value: 'manual', label: s.pmManual, icon: 'document' },
              { value: 'files', label: s.pmFiles, icon: 'upload' },
              { value: 'template', label: s.pmTemplate, icon: 'download' },
              { value: 'contact', label: s.pmContact, icon: 'chat' },
            ]} />
          </Group>
          {packing === 'manual' && <Alert tone="info">{m.docs.manualHint}</Alert>}
          {(packing === 'files' || packing === 'template') && (
            <div className="flex flex-col gap-3 rounded-xs bg-bg p-4">
              {packing === 'template' && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-body">{m.shipping.templateHint}</p>
                  <a href="/templates/fxl-packing-list-v2.xlsx" download="FXL-packing-list.xlsx" className="inline-flex items-center gap-1.5 border-b border-primary pb-0.5 text-sm text-primary hover:text-accent-text">
                    <Icon name="download" size={14} />{m.docs.packingTemplate}
                  </a>
                </div>
              )}
              <Group label={`${m.customs.docPacking} *`} error={err('docPacking')}><FileUpload name="docPacking" kind="packing" locale={locale} customerId={staff?.customerId} /></Group>
            </div>
          )}
          {packing === 'contact' && (
            <div className="flex flex-col gap-4 rounded-xs bg-bg p-4">
              <Alert tone="info">{m.docs.contactHint}</Alert>
              <div className="grid gap-4 md:grid-cols-2">
                <Field label={`${s.supplierName} *`} error={err('supplierName')}><Input name="supplierName" className="bg-white" aria-invalid={!!err('supplierName')} /></Field>
                <Field label={s.supplierPhone} optional={t.common.optional}><Input name="supplierPhone" dir="ltr" className="bg-white text-start" /></Field>
                <Field label={s.supplierNotes} optional={t.common.optional} className="md:col-span-2"><Textarea name="supplierNotes" className="bg-white" /></Field>
              </div>
            </div>
          )}
        </FormSection>

        <FormSection title={`04 · ${m.shipping.addons}`}>
          <p className="-mt-2 text-xs text-muted">{m.shipping.addonsHint}</p>
          <div className="flex flex-col gap-4">
            {(['madeInChinaLabel', 'reinforcedPacking'] as const).map((k) => (
              <div key={k} className="flex flex-col gap-1 rounded-xs bg-bg p-4">
                <Checkbox name={k} label={m.shipping[k]} />
                <p className="ps-6 text-xs leading-relaxed text-muted">{m.shipping[`${k}Hint`]}</p>
              </div>
            ))}
          </div>
        </FormSection>

        <FormSection title={`05 · ${pay.paymentsLabel}`}>
          <Group label={pay.ask}>
            <PickChoice name="paySupplier" value={payFor} onPick={setPayFor} options={[
              { value: 'no', label: pay.askNo, icon: 'user' },
              { value: 'yes', label: pay.askYes, icon: 'cash' },
            ]} />
          </Group>
          {payFor === 'yes' && (
            <>
              <p className="text-xs leading-relaxed text-muted">{pay.askNote}</p>
              <BeneficiaryField locale={locale} prefix="sp_" err={err} />
              <PayMethodFields locale={locale} prefix="sp_" err={err} customerId={staff?.customerId} />
              <PayAmountFields locale={locale} prefix="sp_" err={err} />
            </>
          )}
        </FormSection>

        <FormSection title={`06 · ${m.shipping.notes}`}>
          <Field label={s.notes} optional={t.common.optional}><Textarea name="notes" maxLength={2000} /></Field>
          <FormFooter locale={locale} pending={pending} errors={state?.fields} staff={staff} />
        </FormSection>
      </Card>
    </form>
  );
}
