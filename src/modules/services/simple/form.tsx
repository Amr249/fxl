'use client';

import { useState, type FormEvent } from 'react';
import { DEST_COUNTRIES } from '@/lib/countries';
import type { Dict } from '@/lib/i18n';
import type { FormState } from '@/modules/orders/actions';
import { FormFooter, Group, PickChoice } from '@/modules/orders/form-bits';
import { CURRENCIES } from '@/modules/orders/schema';
import { CityOptions, placeName } from '@/modules/orders/shipping-form';
import { Alert, Button, Card, Checkbox, Field, FormSection, IconButton, Input, Select, Textarea } from '@/ui';
import { useFormAction } from '@/ui/client';
import { FileUpload } from '@/ui/upload';
import type { AddressRow, RefCity, RefPort } from '../types';
import { createSimpleAction } from './actions';
import { dict, type SimpleDict } from './i18n';
import { clearsCustoms, EQUIPMENT_KINDS, isOversize, MAX_LINKS, UNITS, VISIT_SERVICES, type SimpleType } from './schema';

type Props = { type: string; t: Dict; locale: string; cities: RefCity[]; ports: RefPort[]; addresses: AddressRow[] };
type Ctx = { t: Dict; s: SimpleDict; locale: string; err: (f: string) => string | undefined; today: string; cities: RefCity[]; ports: RefPort[]; defCountry: string };

const IMG = '.jpg,.jpeg,.png,.webp,.heic';
const DOCS = '.pdf,.jpg,.jpeg,.png,.webp,.heic,.doc,.docx,.xls,.xlsx';

/** New-request form for sourcing, visit, car and equipment. Shared shell + one body per type. */
export function SimpleForm({ type, t, locale, cities, ports, addresses }: Props) {
  const s = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(createSimpleAction, null);
  const [key] = useState(() => crypto.randomUUID());
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const def = addresses.find((a) => a.isDefault);
  const ctx: Ctx = { t, s, locale, err: (f) => state?.fields?.[f], today, cities, ports, defCountry: def?.country ?? 'SA' };
  const Body = { sourcing: Sourcing, visit: Visit, car: Car, equipment: Equipment }[type as SimpleType];
  if (!Body) return null;
  const last = { sourcing: 4, visit: 3, car: 4, equipment: 4 }[type as SimpleType];

  return (
    <form onSubmit={onSubmit} noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="idempotencyKey" value={key} />
      <input type="hidden" name="type" value={type} />
      <Card className="flex flex-col gap-10">
        {state?.error && <Alert>{state.error}</Alert>}
        <Body {...ctx} />
        <FormSection title={`${pad(last)} · ${s.common.notes}`}>
          <Field label={s.common.notesLabel} optional={t.common.optional}><Textarea name="notes" maxLength={2000} /></Field>
          <FormFooter locale={locale} pending={pending} errors={state?.fields} />
        </FormSection>
      </Card>
    </form>
  );
}

const pad = (n: number) => String(n).padStart(2, '0');
const yesNo = (yes: string, no: string) => [{ value: 'yes', label: yes }, { value: 'no', label: no }];

function Num({ name, label, err, optional, step, min, className }: { name: string; label: string; err?: string; optional?: string; step?: string; min?: number; className?: string }) {
  return (
    <Field label={label} optional={optional} error={err} className={className}>
      <Input name={name} type="number" step={step} min={min} aria-invalid={!!err} />
    </Field>
  );
}

function CountrySelect({ t, value, onChange, label, only }: { t: Dict; value: string; onChange: (c: string) => void; label: string; only?: readonly string[] }) {
  return (
    <Field label={label}>
      <Select name="destCountry" value={value} onChange={(e) => onChange(e.target.value)}>
        {(only ?? DEST_COUNTRIES).map((c) => <option key={c} value={c}>{(t.countries as Record<string, string>)[c] ?? c}</option>)}
      </Select>
    </Field>
  );
}

function PortSelect({ c, country, kinds }: { c: Ctx; country: string; kinds: string[] }) {
  const list = c.ports.filter((p) => p.country === country && kinds.includes(p.kind));
  const name = placeName(c.locale);
  return (
    <Field label={c.s.common.port} error={c.err('portId')} hint={list.length ? undefined : c.s.common.noPorts}>
      <Select key={`p-${country}`} name="portId" defaultValue="" aria-invalid={!!c.err('portId')}>
        <option value="">{c.t.common.choose}</option>
        {list.map((p) => <option key={p.id} value={p.id}>{name(p)}{p.code ? ` (${p.code})` : ''}</option>)}
      </Select>
    </Field>
  );
}

/** Customs question for Saudi Arabia / Sudan; elsewhere a short note (FXL clears only at home). */
function CustomsChoice({ c, country }: { c: Ctx; country: string }) {
  if (!clearsCustoms(country)) return <Alert tone="info">{c.s.common.customsAway}</Alert>;
  return (
    <Group label={c.s.common.customs} hint={c.s.common.customsHint} error={c.err('customs')}>
      <PickChoice key={`cu-${country}`} name="customs" options={yesNo(c.s.common.customsYes, c.s.common.customsNo)} />
    </Group>
  );
}

function Currency({ c, def = 'USD' }: { c: Ctx; def?: string }) {
  return (
    <Field label={c.s.common.currency}>
      <Select name="currency" defaultValue={def} dir="ltr">{CURRENCIES.map((k) => <option key={k} value={k}>{k}</option>)}</Select>
    </Field>
  );
}

// ——— Sourcing ———
function Sourcing(c: Ctx) {
  const { t, s, err } = c;
  const x = s.sourcing;
  const opt = t.common.optional;
  const [mfg, setMfg] = useState('');
  const [links, setLinks] = useState<{ k: string; v: string }[]>(() => [{ k: crypto.randomUUID(), v: '' }]);
  const [country, setCountry] = useState(c.defCountry);
  return (
    <>
      <FormSection title={`01 · ${x.product}`}>
        <div className="grid gap-5 md:grid-cols-2">
          <Field label={x.name} hint={x.nameHint} error={err('productName')} className="md:col-span-2">
            <Input name="productName" maxLength={200} aria-invalid={!!err('productName')} />
          </Field>
          <Field label={x.specs} hint={x.specsHint} error={err('specs')} className="md:col-span-2">
            <Textarea name="specs" maxLength={2000} aria-invalid={!!err('specs')} />
          </Field>
          <div className="grid grid-cols-[1fr_9rem] gap-3">
            <Num name="qty" label={x.qty} err={err('qty')} min={1} />
            <Field label={x.unit}>
              <Select name="unit" defaultValue="piece">{UNITS.map((u) => <option key={u} value={u}>{x.units[u]}</option>)}</Select>
            </Field>
          </div>
          <div className="grid grid-cols-[1fr_8rem] gap-3">
            <Num name="targetPrice" label={x.targetPrice} err={err('targetPrice')} optional={opt} step="0.01" min={0} />
            <Currency c={c} />
          </div>
        </div>
        <Group label={x.manufacturing} error={err('manufacturing')}>
          <PickChoice name="manufacturing" value={mfg} onPick={setMfg} options={[
            { value: 'ready', label: x.ready, hint: x.readyHint, icon: 'package' },
            { value: 'custom', label: x.custom, hint: x.customHint, icon: 'factory' },
          ]} />
        </Group>
        {mfg === 'custom' && (
          <Field label={x.customisation} hint={x.customisationHint} error={err('customisation')}>
            <Textarea name="customisation" maxLength={2000} className="min-h-20" aria-invalid={!!err('customisation')} />
          </Field>
        )}
        <Field label={x.certificates} hint={x.certificatesHint} optional={opt} error={err('certificates')}>
          <Input name="certificates" maxLength={200} />
        </Field>
      </FormSection>

      <FormSection title={`02 · ${x.references}`}>
        <Group label={`${x.links} (${opt})`} hint={x.linksHint}>
          <div className="flex flex-col gap-2">
            {links.map((l, i) => (
              <div key={l.k} className="flex items-start gap-2">
                <div className="flex flex-1 flex-col gap-1">
                  <Input name="links" value={l.v} onChange={(e) => setLinks((ls) => ls.map((r) => (r.k === l.k ? { ...r, v: e.target.value } : r)))}
                    type="url" inputMode="url" dir="ltr" placeholder="https://" maxLength={1000} className="text-start" aria-invalid={!!err(`links.${i}`)} />
                  {err(`links.${i}`) && <span className="text-xs text-accent-text">{err(`links.${i}`)}</span>}
                </div>
                {links.length > 1 && <IconButton type="button" name="close" label={x.removeLink} tone="plain" onClick={() => setLinks((ls) => ls.filter((r) => r.k !== l.k))} />}
              </div>
            ))}
          </div>
          {links.length < MAX_LINKS && (
            <div><Button type="button" variant="outline" size="sm" icon="plus" onClick={() => setLinks((ls) => [...ls, { k: crypto.randomUUID(), v: '' }])}>{x.addLink}</Button></div>
          )}
        </Group>
        <Group label={`${x.images} (${opt})`}>
          <FileUpload name="files" kind="product" locale={c.locale} accept={IMG} />
        </Group>
        <Group label={x.samples} error={err('samples')}>
          <PickChoice name="samples" options={yesNo(x.samplesYes, x.samplesNo)} />
        </Group>
      </FormSection>

      <FormSection title={`03 · ${s.common.destination}`}>
        <div className="grid gap-5 md:grid-cols-3">
          <CountrySelect t={t} label={s.common.destCountry} value={country} onChange={setCountry} />
          <Field label={s.common.destCity} optional={opt} error={err('destCityId')}>
            <Select key={`c-${country}`} name="destCityId" defaultValue="" aria-invalid={!!err('destCityId')}>
              <option value="">{t.common.choose}</option>
              <CityOptions cities={c.cities.filter((x2) => x2.country === country)} locale={c.locale} />
            </Select>
          </Field>
          <Field label={x.neededBy} optional={opt} error={err('neededBy')}>
            <Input name="neededBy" type="date" min={c.today} dir="ltr" className="text-start" aria-invalid={!!err('neededBy')} />
          </Field>
        </div>
      </FormSection>
    </>
  );
}

// ——— Visit ———
function Visit(c: Ctx) {
  const { t, s, err } = c;
  const x = s.visit;
  const [purpose, setPurpose] = useState('');
  const [from, setFrom] = useState('');
  return (
    <>
      <FormSection title={`01 · ${x.trip}`}>
        <Group label={x.purpose} error={err('purpose')}>
          <PickChoice name="purpose" value={purpose} onPick={setPurpose} cols={3} options={[
            { value: 'factories', label: x.factories, hint: x.factoriesHint, icon: 'factory' },
            { value: 'fair', label: x.fair, hint: x.fairHint, icon: 'calendar' },
            { value: 'both', label: x.both, hint: x.bothHint, icon: 'route' },
          ]} />
        </Group>
        <div className="grid gap-5 md:grid-cols-2">
          <Field label={x.city} error={err('cnCityId')}>
            <Select name="cnCityId" defaultValue="" aria-invalid={!!err('cnCityId')}>
              <option value="">{t.common.choose}</option>
              <CityOptions cities={c.cities.filter((k) => k.country === 'CN')} locale={c.locale} />
            </Select>
          </Field>
          {purpose !== 'factories' && (
            <Field label={x.fairName} hint={x.fairNameHint} optional={t.common.optional} error={err('fairName')}>
              <Input name="fairName" maxLength={200} />
            </Field>
          )}
        </div>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          <Field label={x.from} error={err('fromDate')}>
            <Input name="fromDate" type="date" min={c.today} value={from} onChange={(e) => setFrom(e.target.value)} dir="ltr" className="text-start" aria-invalid={!!err('fromDate')} />
          </Field>
          <Field label={x.to} error={err('toDate')}>
            <Input name="toDate" type="date" min={from || c.today} dir="ltr" className="text-start" aria-invalid={!!err('toDate')} />
          </Field>
          <Num name="travellers" label={x.travellers} err={err('travellers')} min={1} />
        </div>
      </FormSection>

      <FormSection title={`02 · ${x.services}`}>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {VISIT_SERVICES.map((k) => (
            <div key={k} className="rounded-xs bg-bg p-4"><Checkbox name="services" value={k} label={x.opts[k]} /></div>
          ))}
        </div>
        <Field label={x.interests} hint={x.interestsHint} error={err('interests')}>
          <Textarea name="interests" maxLength={2000} aria-invalid={!!err('interests')} />
        </Field>
      </FormSection>
    </>
  );
}

// ——— Car ———
function Car(c: Ctx) {
  const { t, s, err } = c;
  const x = s.car;
  const opt = t.common.optional;
  const [condition, setCondition] = useState('');
  const [purchase, setPurchase] = useState('');
  const [country, setCountry] = useState(c.defCountry);
  return (
    <>
      <FormSection title={`01 · ${x.vehicle}`}>
        <Group label={x.condition} hint={condition === 'used' ? x.usedHint : undefined} error={err('condition')}>
          <PickChoice name="condition" value={condition} onPick={setCondition} options={[{ value: 'new', label: x.new, icon: 'car' }, { value: 'used', label: x.used, icon: 'car' }]} />
        </Group>
        <div className="grid gap-5 md:grid-cols-2">
          <Field label={x.make} hint={x.makeHint} error={err('make')}><Input name="make" maxLength={200} aria-invalid={!!err('make')} /></Field>
          <Field label={x.model} error={err('model')}><Input name="model" maxLength={200} aria-invalid={!!err('model')} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Num name="year" label={x.year} err={err('year')} min={1950} />
            <Num name="qty" label={x.qty} err={err('qty')} min={1} />
          </div>
          <Field label={x.vin} hint={x.vinHint} optional={opt} error={err('vin')}>
            <Input name="vin" maxLength={30} dir="ltr" className="text-start uppercase" autoComplete="off" aria-invalid={!!err('vin')} />
          </Field>
        </div>
      </FormSection>

      <FormSection title={`02 · ${x.buying}`}>
        <Group label={x.purchase} error={err('purchase')}>
          <PickChoice name="purchase" value={purchase} onPick={setPurchase} options={[
            { value: 'fxl', label: x.fxlBuys, hint: x.fxlBuysHint, icon: 'card' },
            { value: 'bought', label: x.bought, hint: x.boughtHint, icon: 'check' },
          ]} />
        </Group>
        {purchase === 'bought' && (
          <div className="grid gap-5 md:grid-cols-2">
            <Field label={x.seller} optional={opt}><Input name="sellerName" maxLength={200} /></Field>
            <Field label={x.sellerContact} optional={opt}><Input name="sellerContact" maxLength={200} dir="ltr" className="text-start" /></Field>
          </div>
        )}
        <div className="grid grid-cols-[1fr_8rem] gap-3 md:max-w-md">
          <Num name="budget" label={s.common.budget} err={err('budget')} optional={opt} step="0.01" min={0} />
          <Currency c={c} />
        </div>
      </FormSection>

      <FormSection title={`03 · ${x.shipping}`}>
        <Group label={x.method} error={err('shipMethod')}>
          <PickChoice name="shipMethod" options={[
            { value: 'container', label: x.container, hint: x.containerHint, icon: 'container' },
            { value: 'roro', label: x.roro, hint: x.roroHint, icon: 'ship' },
          ]} />
        </Group>
        <div className="grid gap-5 md:grid-cols-2">
          <CountrySelect t={t} label={s.common.destCountry} value={country} onChange={setCountry} />
          <PortSelect c={c} country={country} kinds={['sea']} />
        </div>
        <CustomsChoice c={c} country={country} />
      </FormSection>
    </>
  );
}

// ——— Equipment ———
function Equipment(c: Ctx) {
  const { t, s, err } = c;
  const x = s.equipment;
  const opt = t.common.optional;
  const [dims, setDims] = useState<Record<string, number>>({});
  const [purchased, setPurchased] = useState('');
  const [deliverTo, setDeliverTo] = useState('');
  const [country, setCountry] = useState(c.defCountry);
  const kinds = EQUIPMENT_KINDS.map((k) => ({ value: k, label: x[k], hint: x[`${k}Hint` as const], icon: ({ machine: 'factory', line: 'route', crane: 'weight', other: 'package' } as const)[k] }));
  const onDims = (e: FormEvent<HTMLDivElement>) => {
    const el = e.target as HTMLInputElement;
    setDims((d) => ({ ...d, [el.name]: Number(el.value.replace(/[٠-٩]/g, (k) => String(k.charCodeAt(0) - 0x660))) || 0 }));
  };
  return (
    <>
      <FormSection title={`01 · ${x.item}`}>
        <Group label={x.kind} error={err('kind')}><PickChoice name="kind" options={kinds} cols={4} /></Group>
        <div className="grid gap-5 md:grid-cols-[1fr_10rem]">
          <Field label={x.description} hint={x.descriptionHint} error={err('description')}>
            <Textarea name="description" maxLength={2000} aria-invalid={!!err('description')} />
          </Field>
          <Num name="qty" label={x.qty} err={err('qty')} min={1} />
        </div>
        <Group label={x.size} hint={x.sizeHint}>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4" onInput={onDims}>
            <Num name="lengthM" label={x.length} err={err('lengthM')} step="0.01" min={0} />
            <Num name="widthM" label={x.width} err={err('widthM')} step="0.01" min={0} />
            <Num name="heightM" label={x.height} err={err('heightM')} step="0.01" min={0} />
            <Num name="weightT" label={x.weight} err={err('weightT')} step="0.001" min={0} />
          </div>
        </Group>
        {isOversize(dims) && <Alert tone="warning">{x.oversize}</Alert>}
        <Group label={`${x.attachments} (${opt})`}>
          <FileUpload name="files" kind="other" locale={c.locale} accept={DOCS} />
        </Group>
      </FormSection>

      <FormSection title={`02 · ${x.status}`}>
        <div className="grid gap-5 md:grid-cols-2">
          <Group label={x.purchased} error={err('purchased')}>
            <PickChoice name="purchased" value={purchased} onPick={setPurchased} cols={1} options={yesNo(x.purchasedYes, x.purchasedNo)} />
          </Group>
          <Group label={x.inspection} error={err('inspection')}>
            <PickChoice name="inspection" cols={1} options={yesNo(x.inspectionYes, x.inspectionNo)} />
          </Group>
          {purchased === 'yes' && (
            <Field label={x.supplier} error={err('supplierName')}><Input name="supplierName" maxLength={200} aria-invalid={!!err('supplierName')} /></Field>
          )}
          <Field label={x.readyDate} optional={opt} error={err('readyDate')}>
            <Input name="readyDate" type="date" min={c.today} dir="ltr" className="text-start" aria-invalid={!!err('readyDate')} />
          </Field>
        </div>
      </FormSection>

      <FormSection title={`03 · ${s.common.destination}`}>
        <div className="grid gap-5 md:grid-cols-2">
          <CountrySelect t={t} label={s.common.destCountry} value={country} onChange={setCountry} />
          <div className="hidden md:block" />
        </div>
        <Group label={x.deliverTo} error={err('deliverTo')}>
          <PickChoice name="deliverTo" value={deliverTo} onPick={setDeliverTo} options={[
            { value: 'city', label: x.toCity, icon: 'location' }, { value: 'port', label: x.toPort, icon: 'ship' },
          ]} />
        </Group>
        {deliverTo === 'city' && (
          <Field label={s.common.destCity} error={err('destCityId')} className="md:max-w-md">
            <Select key={`c-${country}`} name="destCityId" defaultValue="" aria-invalid={!!err('destCityId')}>
              <option value="">{t.common.choose}</option>
              <CityOptions cities={c.cities.filter((k) => k.country === country)} locale={c.locale} />
            </Select>
          </Field>
        )}
        {deliverTo === 'port' && <div className="md:max-w-md"><PortSelect c={c} country={country} kinds={['sea', 'dry']} /></div>}
        <CustomsChoice c={c} country={country} />
      </FormSection>
    </>
  );
}
