'use client';

import { profileLabels } from './profile-labels';
import Link from '@/ui/link';
import { useState, type FormEvent } from 'react';
import { CountryPicker } from '@/modules/auth/country-picker';
import { OrderDocs, PackingTemplate } from '@/modules/orders/order-docs';
import { CONTAINER_TYPES } from '@/modules/orders/schema';
import { CityOptions, placeName, type City, type Port } from '@/modules/orders/shipping-form';
import { ChinaCitySelect } from '@/modules/orders/china-city';
import { Alert, Button, Checkbox, Field, Input, Select, Textarea, cx, inputCls } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { editCustomerAction, createLeadAction, createStaffOrderAction, type LeadState, type StaffOrderState } from './actions';
import type { Cond, FieldDef } from './fields';
import type { LeadsDict } from './i18n';

type Option = { value: string; label: string };

type Profile = { id:string; fullName:string; companyName:string|null; country:string; phone:string; email:string|null };

function ProfileFields({ d, locale, err, profile }: { d:LeadsDict; locale:string; err:(key:string)=>string|undefined; profile?:Profile }) {
  return <>
      <Field label={d.fullName} error={err('fullName')}><Input name="fullName" defaultValue={profile?.fullName ?? undefined} maxLength={120} autoComplete="off" aria-invalid={!!err('fullName')} /></Field>
      <Field label={d.company} optional={d.optional}><Input name="companyName" defaultValue={profile?.companyName ?? undefined} maxLength={160} autoComplete="off" /></Field>
      {/* not a <label>: the picker has its own button and search box */}
      <div className="flex flex-col gap-2">
        <span className="text-sm text-ink">{d.country}</span>
        <CountryPicker name="country" defaultValue={profile?.country ?? undefined} locale={locale} className={inputCls} searchLabel={d.countrySearch} emptyLabel={d.countryNone} />
        {err('country') && <span className="text-xs text-accent-text">{err('country')}</span>}
      </div>
      <Field label={d.phone} error={err('phone')}><Input name="phone" defaultValue={profile?.phone ?? undefined} type="tel" dir="ltr" className="text-start" maxLength={20} autoComplete="off" aria-invalid={!!err('phone')} /></Field>
      <Field label={d.email} optional={d.optional} error={err('email')}><Input name="email" defaultValue={profile?.email ?? undefined} type="email" dir="ltr" className="text-start" maxLength={160} autoComplete="off" aria-invalid={!!err('email')} /></Field>
  </>;
}

export function CustomerEditor({ profile, locale, d }: { profile:Profile; locale:string; d:LeadsDict }) {
  const [open, setOpen] = useState(false);
  const ar = locale === 'ar';
  if (!open) return <Button type="button" size="sm" variant="outline" className="mt-4" onClick={() => setOpen(true)}>
    {profileLabels[ar ? 'ar' : 'en'].edit}
  </Button>;
  return <ProfileForm {...{ profile, locale, d }} close={() => setOpen(false)} />;
}

function ProfileForm({ profile, locale, d, close }: { profile:Profile; locale:string; d:LeadsDict; close:()=>void }) {
  const [state, onSubmit, pending] = useFormAction<LeadState>(async (prev, fd) => {
    const result = await editCustomerAction(prev, fd);
    if (result?.ok) close();
    return result;
  }, null);
  const ar = locale === 'ar';
  const original = encodeURIComponent(JSON.stringify([profile.fullName, profile.companyName, profile.country, profile.phone, profile.email]));
  return <form onSubmit={onSubmit} className="mt-5 grid gap-4 border-t border-line pt-4" noValidate>
    <input type="hidden" name="id" value={profile.id} />
    <input type="hidden" name="locale" value={locale} />
    <input type="hidden" name="original" value={original} />
    <ProfileFields {...{ profile, d, locale }} err={key => state?.fields?.[key]} />
    <p className="text-xs text-muted">{ar ? 'تغيير الجوال أو البريد يُنهي جلسات العميل ويلغي توثيق وسيلة التواصل التي تغيّرت.' : 'Changing phone or email signs the customer out and clears verification for the changed contact.'}</p>
    {state?.error && <Alert>{state.error}</Alert>}
    <div className="flex flex-wrap gap-2">
      <SubmitButton pending={pending} variant="accent" icon="check">{profileLabels[ar ? 'ar' : 'en'].save}</SubmitButton>
      <Button type="button" disabled={pending} variant="outline" onClick={close}>{ar ? 'إلغاء' : 'Cancel'}</Button>
    </div>
  </form>;
}

export function LeadForm({ d, locale, sources, owners, me }: { d: LeadsDict; locale: string; sources: Option[]; owners?: { id: string; name: string }[]; me: string }) {
  const [state, onSubmit, pending] = useFormAction<LeadState>(createLeadAction, null);
  const err = (f: string) => state?.fields?.[f];
  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <ProfileFields {...{ d, locale, err }} />
      <Field label={d.source}>
        <Select name="source" defaultValue="whatsapp">{sources.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</Select>
      </Field>
      {owners && (
        <Field label={d.owner} error={err('ownerId')} className="sm:col-span-2">
          <Select name="ownerId" required defaultValue={owners.some((o) => o.id === me) ? me : ""}><option disabled value="">—</option>{owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select>
        </Field>
      )}
      <Field label={d.note} optional={d.optional} className="sm:col-span-2"><Textarea name="note" maxLength={2000} /></Field>
      {state?.error && (state.existing || !['fullName', 'country', 'phone', 'email', 'ownerId'].some((f) => err(f) === state.error)) && (
        <div className="sm:col-span-2">
          <Alert>
            {state.error}
            {state.existing && <> <Link href={`/${locale}/staff/customers/${state.existing}`} className="underline underline-offset-4">{d.openExisting}</Link></>}
          </Alert>
        </div>
      )}
      <div className="sm:col-span-2"><SubmitButton pending={pending} variant="accent" icon="check">{d.create}</SubmitButton></div>
    </form>
  );
}

type AddressOpt = { id: string; label: string; country: string };

/**
 * One form for every request type, drawn from the field list of modules/leads/fields.ts.
 * Selects that other fields depend on are kept in state; a hidden field is not sent.
 */
export function StaffOrderForm({ d, locale, customerId, type, fields, cities, ports, addresses, containerLabels }: {
  d: LeadsDict; locale: string; customerId: string; type: string; fields: FieldDef[];
  cities: City[]; ports: Port[]; addresses: AddressOpt[]; containerLabels: Record<string, string>;
}) {
  const [state, onSubmit, pending] = useFormAction<StaffOrderState>(createStaffOrderAction, null);
  const [key] = useState(() => crypto.randomUUID());
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(fields.filter((f) => f.kind === 'select').map((f) => [f.name, f.def ?? ''])));
  const [rows, setRows] = useState([0]);
  const name = placeName(locale);

  // Effective values, top to bottom: a hidden select, or one whose value is no longer offered, counts as empty.
  const eff: Record<string, string> = {};
  const holds = (c: Cond) => c.in.includes(eff[c.field] ?? '');
  const shown = fields.filter((f) => {
    const on = (f.when ?? []).every(holds);
    if (f.kind === 'select') {
      const v = vals[f.name] ?? '';
      eff[f.name] = on && f.options!.some((o) => o.value === v && (!o.when || holds(o.when))) ? v : '';
    }
    return on;
  });
  const countryOf = (f: FieldDef) => (typeof f.country === 'string' ? f.country : f.country ? eff[f.country.from] : '');
  const kindsOf = (f: FieldDef) => (Array.isArray(f.kinds) ? f.kinds : f.kinds ? f.kinds.map[eff[f.kinds.from] ?? ''] : undefined);
  const err = (f: string) => state?.fields?.[f] ?? Object.entries(state?.fields ?? {}).find(([k]) => k.startsWith(`${f}.`))?.[1];
  const onChange = (e: FormEvent<HTMLFormElement>) => {
    const el = e.target as HTMLSelectElement;
    if (el.tagName === 'SELECT' && el.name in vals) setVals((p) => ({ ...p, [el.name]: el.value }));
  };

  const control = (f: FieldDef) => {
    const bad = !!err(f.name);
    const dir = f.ltr ? { dir: 'ltr' as const, className: 'text-start' } : {};
    switch (f.kind) {
      case 'text': return <Input name={f.name} defaultValue={f.def} maxLength={200} autoComplete="off" aria-invalid={bad} {...dir} />;
      case 'textarea': return <Textarea name={f.name} maxLength={2000} className={cx('min-h-24', dir.className)} dir={dir.dir} aria-invalid={bad} />;
      case 'number': return <Input name={f.name} type="number" step={f.step} defaultValue={f.def} aria-invalid={bad} />;
      case 'date': return <Input name={f.name} type="date" dir="ltr" className="text-start" aria-invalid={bad} />;
      case 'select': return (
        <Select name={f.name} value={eff[f.name]} onChange={() => {}} aria-invalid={bad}>
          {!f.def && <option value="">{d.choose}</option>}
          {f.options!.filter((o) => !o.when || holds(o.when)).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
      );
      case 'city': {
        const country = countryOf(f);
        if (country === 'CN') return <ChinaCitySelect cities={cities} locale={locale} name={f.name} invalid={bad} />;
        return (
          <Select key={country} name={f.name} defaultValue="" aria-invalid={bad}>
            <option value="">{d.choose}</option>
            <CityOptions cities={cities.filter((c) => c.country === country)} locale={locale} />
          </Select>
        );
      }
      case 'port': {
        const country = countryOf(f);
        const kinds = kindsOf(f);
        return (
          <Select key={`${country}-${kinds?.join()}`} name={f.name} defaultValue="" aria-invalid={bad}>
            <option value="">{d.choose}</option>
            {ports.filter((p) => p.country === country && (!kinds || kinds.includes(p.kind))).map((p) => <option key={p.id} value={p.id}>{name(p)}</option>)}
          </Select>
        );
      }
      case 'address': {
        const country = countryOf(f);
        return (
          <Select key={country} name={f.name} defaultValue="" aria-invalid={bad}>
            <option value="">{d.choose}</option>
            {addresses.filter((a) => a.country === country).map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </Select>
        );
      }
      default: return null;
    }
  };

  return (
    <form onSubmit={onSubmit} onChange={onChange} className="grid gap-4 sm:grid-cols-2" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="customerId" value={customerId} />
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name="idempotencyKey" value={key} />
      {shown.map((f) => {
        const wide = f.wide ? 'sm:col-span-2' : undefined;
        const label = f.req ? `${f.label} *` : f.label;
        if (f.kind === 'check') return <Checkbox key={f.name} name={f.name} value="on" label={f.label} className="self-center" />;
        if (f.kind === 'checks' || f.kind === 'containers' || f.kind === 'items')
          return (
            <div key={f.name} role="group" aria-label={f.label} className={cx('flex flex-col gap-2', wide)}>
              <span className="text-sm text-ink">{label}</span>
              {f.kind === 'checks' && (
                <div className="flex flex-wrap gap-x-6 gap-y-3">{f.options!.map((o) => <Checkbox key={o.value} name={f.name} value={o.value} label={o.label} />)}</div>
              )}
              {f.kind === 'containers' && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {CONTAINER_TYPES.map((k) => (
                    <label key={k} className="flex flex-col gap-1 text-xs text-muted">{containerLabels[k] ?? k}<Input name={`container_${k}`} type="number" placeholder="0" /></label>
                  ))}
                </div>
              )}
              {f.kind === 'items' && (
                <div className="flex flex-col gap-3">
                  {rows.map((id, i) => (
                    <div key={id} className="grid gap-3 rounded-xs bg-bg p-4 sm:grid-cols-6 [&_input]:bg-white">
                      <Input name="itemName" placeholder={d.f.itemName} maxLength={200} aria-label={d.f.itemName} className="sm:col-span-2" autoComplete="off" />
                      <Input name="itemUrl" placeholder={d.f.itemUrl} maxLength={1000} aria-label={d.f.itemUrl} dir="ltr" className="text-start sm:col-span-2" autoComplete="off" />
                      <Input name="itemQty" type="number" placeholder={d.f.itemQty} aria-label={d.f.itemQty} />
                      <Input name="itemPrice" type="number" step="0.01" placeholder={d.f.itemPrice} aria-label={d.f.itemPrice} />
                      <Input name="itemDesc" placeholder={d.f.itemDesc} maxLength={1000} aria-label={d.f.itemDesc} className="sm:col-span-5" autoComplete="off" />
                      {rows.length > 1 && <button type="button" onClick={() => setRows(rows.filter((x) => x !== id))} className="text-sm text-accent-text hover:underline" aria-label={`${d.removeItem} ${i + 1}`}>{d.removeItem}</button>}
                    </div>
                  ))}
                  {rows.length < 20 && <div><Button type="button" variant="outline" size="sm" icon="plus" onClick={() => setRows([...rows, Math.max(...rows) + 1])}>{d.addItem}</Button></div>}
                </div>
              )}
              {err(f.name) && <span className="text-xs text-accent-text">{err(f.name)}</span>}
            </div>
          );
        return <Field key={f.name} label={label} error={err(f.name)} className={wide}>{control(f)}</Field>;
      })}
      {type === 'shipping' && <div className="sm:col-span-2"><OrderDocs locale={locale} customerId={customerId} shipping country={eff.destCountry} required={!(eff.mode === 'sea' && eff.seaMethod === 'lcl')} skipPacking errors={state?.fields} /></div>}
      {type === 'shipping' && eff.packingMethod === 'template' && <div className="sm:col-span-2"><PackingTemplate locale={locale} customerId={customerId} error={err("docPacking")} /></div>}
      <Checkbox name="ack" value="on" label={d.ack} className="sm:col-span-2" />
      {state?.error && <div className="sm:col-span-2"><Alert>{state.error}</Alert></div>}
      <div className="sm:col-span-2"><SubmitButton pending={pending} variant="accent" icon="send">{d.createOrder}</SubmitButton></div>
    </form>
  );
}

/** The service picker above the form: a plain link per request type. */
export function TypeLinks({ types, active, href }: { types: Option[]; active?: string; href: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      {types.map((t) => (
        <Link key={t.value} href={`${href}?type=${t.value}`} scroll={false}
          className={cx('rounded-xs px-4 py-2 text-sm', t.value === active ? 'bg-primary text-white' : 'bg-bg text-ink hover:bg-tint hover:text-primary')}>{t.label}</Link>
      ))}
    </div>
  );
}
