'use client';

import { useEffect, useRef, useState } from 'react';
import type { Dict } from '@/lib/i18n';
import { Alert, Badge, Button, Checkbox, Choice, Field, FormSection, Icon, Input, Select, Textarea } from '@/ui';
import { OtpInput, SubmitButton, useFormAction } from '@/ui/client';
import {
  addAddressAction, confirmContactCodeAction, saveNotifyAction, saveProfileAction, sendContactCodeAction,
  type AccountState, type ContactState,
} from './actions';
import type { CustomersDict } from './i18n';

export function ProfileForm({ t, locale, c }: { t: Dict; locale: string; c: { fullName: string; companyName: string | null; otpChannel: string } }) {
  const [state, action, pending] = useFormAction<AccountState>(saveProfileAction, null);
  return (
    <form onSubmit={action} className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />
      {state?.ok && <Alert tone="success">{state.ok}</Alert>}
      {state?.error && <Alert>{state.error}</Alert>}
      <div className="grid gap-5 md:grid-cols-2">
        <Field label={t.auth.fullName}><Input name="fullName" defaultValue={c.fullName} autoComplete="name" required /></Field>
        <Field label={t.auth.company} optional={t.common.optional}><Input name="companyName" defaultValue={c.companyName ?? ''} autoComplete="organization" /></Field>
      </div>
      <FormSection title={t.account.preferred}>
        <Choice name="otpChannel" defaultValue={c.otpChannel} options={[{ value: 'whatsapp', label: t.auth.whatsapp, icon: 'chat' }, { value: 'email', label: t.auth.email, icon: 'mail' }]} />
      </FormSection>
      <div><SubmitButton pending={pending} icon="check">{t.common.save}</SubmitButton></div>
    </form>
  );
}

export function NotifyForm({ t, d, locale, c }: { t: Dict; d: CustomersDict; locale: string; c: { notifyWhatsapp: boolean; notifyEmail: boolean } }) {
  const [state, action, pending] = useFormAction<AccountState>(saveNotifyAction, null);
  const a = d.account;
  const row = (name: string, on: boolean, label: string, hint: string, icon: 'chat' | 'mail') => (
    <label className="flex cursor-pointer items-start gap-3 rounded-xs bg-bg p-4 hover:bg-tint has-[:checked]:bg-tint">
      <Icon name={icon} size={20} className="mt-0.5 shrink-0 text-primary" />
      <span className="flex flex-1 flex-col gap-1"><span className="text-[15px] text-ink">{label}</span><span className="text-xs text-muted">{hint}</span></span>
      <input type="checkbox" name={name} defaultChecked={on} className="mt-1 size-4 accent-primary" />
    </label>
  );
  return (
    <form onSubmit={action} className="flex flex-col gap-5">
      <input type="hidden" name="locale" value={locale} />
      {state?.ok && <Alert tone="success">{state.ok}</Alert>}
      <div className="grid gap-2 md:grid-cols-2">
        {row('notifyWhatsapp', c.notifyWhatsapp, a.notifyWa, a.notifyWaHint, 'chat')}
        {row('notifyEmail', c.notifyEmail, a.notifyEmail, a.notifyEmailHint, 'mail')}
      </div>
      <div><SubmitButton pending={pending} variant="outline" size="sm" icon="check">{t.common.save}</SubmitButton></div>
    </form>
  );
}

/** Step 2 of a contact verification: type the code that was sent. */
type ContactAct = (s: ContactState, fd: FormData) => Promise<ContactState>;

function CodeStep({ t, d, locale, ticket, sentTo, devCode, channel, onDone, confirm = confirmContactCodeAction }: {
  t: Dict; d: CustomersDict; locale: string; ticket: string; sentTo: string; devCode?: string; channel: 'whatsapp' | 'email'; onDone: (msg: string) => void; confirm?: ContactAct;
}) {
  const [state, action, pending] = useFormAction<ContactState>(confirm, null);
  useEffect(() => { if (state?.ok) onDone(state.ok); }, [state, onDone]);
  return (
    <form onSubmit={action} className="flex flex-col gap-4 rounded-xs bg-bg p-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="ticket" value={ticket} />
      <p className="text-sm leading-relaxed text-body">{channel === 'whatsapp' ? d.account.codeSentWa : d.account.codeSentEmail} <bdi dir="ltr" className="text-ink">{sentTo}</bdi></p>
      {devCode && <Alert tone="info">{t.auth.devCode} <bdi dir="ltr" className="tracking-widest text-ink">{devCode}</bdi></Alert>}
      {state?.error && <Alert>{state.error}</Alert>}
      <OtpInput key={state?.error ?? 'otp'} />
      <SubmitButton pending={pending} size="sm" icon="check" full>{d.account.confirm}</SubmitButton>
    </form>
  );
}

/** One contact (phone or email): status, verify the current value, or change it — both by a code sent to the value. */
export function ContactChannel({ t, d, locale, field, value, verified, send = sendContactCodeAction, confirm = confirmContactCodeAction, badge = true }: {
  t: Dict; d: CustomersDict; locale: string; field: 'email' | 'phone'; value: string; verified: boolean;
  /** the staff system passes its own actions (the staff member's email / mobile) and hides the verified badge */
  send?: ContactAct; confirm?: ContactAct; badge?: boolean;
}) {
  const [state, action, pending] = useFormAction<ContactState>(send, null);
  const [mode, setMode] = useState<'view' | 'change'>('view');
  const [done, setDone] = useState<{ ticket: string; msg: string } | null>(null);
  const a = d.account;
  const channel = field === 'email' ? 'email' : 'whatsapp';
  const pendingCode = state?.ticket && done?.ticket !== state.ticket ? state : null;
  const finish = (msg: string) => { setDone({ ticket: state!.ticket!, msg }); setMode('view'); };

  return (
    <div className="flex flex-col gap-3 border-b border-line pb-5 last:border-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xs bg-primary text-white"><Icon name={field === 'email' ? 'mail' : 'chat'} size={18} /></span>
          <div className="min-w-0">
            <p className="text-xs text-muted">{field === 'email' ? a.email : a.phone}</p>
            <p className="truncate text-[15px] text-ink"><bdi dir="ltr">{value || '—'}</bdi></p>
          </div>
        </div>
        {badge && <Badge tone={verified ? 'success' : 'warning'}>{verified ? t.account.verified : t.account.notVerified}</Badge>}
      </div>
      {done && !pendingCode && <Alert tone="success">{done.msg}</Alert>}
      {state?.error && !pendingCode && <Alert>{state.error}</Alert>}

      {pendingCode ? (
        <CodeStep key={pendingCode.ticket} t={t} d={d} locale={locale} ticket={pendingCode.ticket!} sentTo={pendingCode.sentTo!} devCode={pendingCode.devCode} channel={channel} onDone={finish} confirm={confirm} />
      ) : mode === 'change' ? (
        <form onSubmit={action} className="flex flex-col gap-3 rounded-xs bg-bg p-4">
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="field" value={field} />
          <Field label={field === 'email' ? a.newEmail : a.newPhone} hint={field === 'email' ? a.newEmailHint : a.newPhoneHint}>
            <Input name="value" type={field === 'email' ? 'email' : 'tel'} dir="ltr" defaultValue={state?.value} className="bg-white text-start" required aria-invalid={state?.field === 'value'} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <SubmitButton pending={pending} size="sm" icon="send">{a.sendCode}</SubmitButton>
            <Button type="button" variant="white" size="sm" icon="close" onClick={() => setMode('view')}>{a.cancel}</Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {!verified && (
            <form onSubmit={action}>
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="field" value={field} />
              <SubmitButton pending={pending} size="sm" icon="send">{a.verify}</SubmitButton>
            </form>
          )}
          <Button type="button" variant="outline" size="sm" icon="arrow-up-right" onClick={() => setMode('change')}>{a.change}</Button>
        </div>
      )}
    </div>
  );
}

type City = { id: number; country: string; region: string | null; nameAr: string; nameEn: string };

export function AddressForm({ t, locale, cities }: { t: Dict; locale: string; cities: City[] }) {
  const [state, action, pending] = useFormAction<AccountState>(addAddressAction, null);
  const [country, setCountry] = useState<'SA' | 'SD'>('SA');
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) form.current?.reset(); }, [state]); // empty the form once the address is saved
  const a = t.account;
  const list = cities.filter((c) => c.country === country);
  const regions = [...new Set(list.map((c) => c.region ?? ''))];
  return (
    <form ref={form} onSubmit={action} className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />
      {state?.ok && <Alert tone="success">{state.ok}</Alert>}
      {state?.error && <Alert>{state.error}</Alert>}
      <div className="grid gap-5 md:grid-cols-2">
        <Field label={t.auth.country}>
          <Select name="country" value={country} onChange={(e) => setCountry(e.target.value as 'SA' | 'SD')}>
            <option value="SA">{t.countries.SA}</option><option value="SD">{t.countries.SD}</option>
          </Select>
        </Field>
        <Field label={a.label} optional={t.common.optional}><Input name="label" placeholder={locale !== 'ar' ? 'Warehouse, Office…' : 'المستودع، المكتب…'} /></Field>
        <Field label={a.recipient}><Input name="recipientName" required /></Field>
        <Field label={a.deliveryPhone}><Input name="phone" type="tel" dir="ltr" className="text-start" required /></Field>
        <Field label={a.city}>
          <Select name="cityId" defaultValue="" required>
            <option value="">{t.common.choose}</option>
            {regions.map((r) => <optgroup key={r} label={r}>{list.filter((c) => (c.region ?? '') === r).map((c) => <option key={c.id} value={c.id}>{locale !== 'ar' ? c.nameEn : c.nameAr}</option>)}</optgroup>)}
          </Select>
        </Field>
        {country === 'SA' ? (
          <>
            <Field label={a.district}><Input name="district" /></Field>
            <Field label={a.street}><Input name="street" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={a.building}><Input name="buildingNo" inputMode="numeric" dir="ltr" /></Field>
              <Field label={a.additional} optional={t.common.optional}><Input name="additionalNo" inputMode="numeric" dir="ltr" /></Field>
            </div>
            <Field label={a.postal}><Input name="postalCode" inputMode="numeric" dir="ltr" /></Field>
            <Field label={a.short} optional={t.common.optional}><Input name="shortAddress" dir="ltr" placeholder="RRRD2929" className="uppercase" /></Field>
          </>
        ) : (
          <div className="md:col-span-2"><Field label={a.addressText}><Textarea name="addressText" /></Field></div>
        )}
        <div className="md:col-span-2"><Field label={a.mapUrl} optional={t.common.optional}><Input name="mapUrl" type="url" dir="ltr" className="text-start" /></Field></div>
      </div>
      <Checkbox name="isDefault" label={a.makeDefault} />
      <div><SubmitButton pending={pending} icon="plus">{a.addAddress}</SubmitButton></div>
    </form>
  );
}
