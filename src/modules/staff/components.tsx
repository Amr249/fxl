'use client';

import { useEffect, useRef } from 'react';
import Link from '@/ui/link';
import { Alert, Checkbox, Field, Input, Select } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { PasswordInput } from '@/ui/password';
import type { FormState } from '@/modules/auth/actions';
import { AuthField, AuthHeader, AuthInput, AuthPassword, AuthSubmit, Status } from '@/modules/auth/components';
import { addStaffAction, staffCommandAction, staffDetailsAction, staffPasswordAction, staffPasswordSignInAction, staffRateAction, staffSalesAction, staffUsernameAction, type TeamState } from './actions';
import type { PerfDict } from '@/modules/performance/i18n';
import type { StaffDict } from './i18n';

const ROLES = ['admin', 'ops', 'finance', 'support', 'pricing'] as const;

export function StaffSignInForm({ d, locale, notice, forgot }: { d: StaffDict; locale: string; notice?: string; forgot: string }) {
  const [state, onSubmit, pending] = useFormAction<FormState>(staffPasswordSignInAction, null);
  return (
    <>
      <AuthHeader label={d.auth.label} title={d.auth.signInTitle} />
      {notice && <Status>{notice}</Status>}
      <form onSubmit={onSubmit} className="grid gap-4" noValidate>
        <input type="hidden" name="locale" value={locale} />
        <AuthField label={d.auth.username}>
          <AuthInput name="username" defaultValue={state?.values?.username} autoComplete="username" autoCapitalize="none" dir="ltr" className="text-start" required />
        </AuthField>
        <AuthField label={d.auth.password}>
          <AuthPassword name="password" autoComplete="current-password" aria-label={d.auth.password} show={d.auth.showPassword} hide={d.auth.hidePassword} required />
        </AuthField>
        <Link className="-mt-1 justify-self-start text-[13px] text-primary underline-offset-4 hover:underline" href={`/${locale}/staff/forgot-password`}>{forgot}</Link>
        <AuthSubmit pending={pending}>{d.auth.signIn}</AuthSubmit>
        {state?.error && <Status error>{state.error}</Status>}
      </form>
    </>
  );
}

export function StaffUsernameForm({ d, locale, username }: { d: StaffDict; locale: string; username: string }) {
  const [state, action, pending] = useFormAction<TeamState>(staffUsernameAction, null);
  return (
    <form onSubmit={action} className="flex flex-col gap-3">
      <input type="hidden" name="locale" value={locale} />
      <div className="flex items-center gap-2">
        <Input name="username" defaultValue={username} dir="ltr" autoCapitalize="none" autoComplete="username" aria-label={d.team.username} className="h-10 flex-1 text-start text-sm" required />
        <SubmitButton pending={pending} size="sm" variant="outline" icon={false}>{d.team.save}</SubmitButton>
      </div>
      {state?.ok && <p className="text-xs text-muted">{state.ok}</p>}
      {state?.error && <p className="text-xs text-accent-text">{state.error}</p>}
    </form>
  );
}

/** New password for one staff member (shown to admins on every row, and to everyone on their own row). */
export function StaffPasswordForm({ d, locale, id }: { d: StaffDict; locale: string; id: string }) {
  const [state, action, pending] = useFormAction<TeamState>(staffPasswordAction, null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) form.current?.reset(); }, [state]);
  return (
    <div className="flex flex-col gap-1">
      <form ref={form} onSubmit={action} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="id" value={id} />
        <PasswordInput name="password" autoComplete="new-password" placeholder={d.team.newPassword} aria-label={d.team.newPassword} show={d.auth.showPassword} hide={d.auth.hidePassword} className="h-10 w-52 max-sm:w-full" required minLength={8} />
        <SubmitButton pending={pending} size="sm" variant="outline" icon={false}>{d.team.setPassword}</SubmitButton>
      </form>
      {state?.ok && <p className="text-xs text-muted">{state.ok}</p>}
      {state?.error && <p className="text-xs text-accent-text">{state.error}</p>}
    </div>
  );
}

export function AddStaffForm({ d, locale }: { d: StaffDict; locale: string }) {
  const [state, action, pending] = useFormAction<TeamState>(addStaffAction, null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) form.current?.reset(); }, [state]);
  const v = state?.values ?? {};
  const bad = (f: string) => state?.field === f;
  return (
    <form ref={form} onSubmit={action} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {state?.ok && <Alert tone="success">{state.ok}</Alert>}
      {state?.error && <Alert>{state.error}</Alert>}
      <Field label={d.team.name}><Input name="name" defaultValue={v.name} required aria-invalid={bad('name')} /></Field>
      <Field label={d.team.email}><Input name="email" type="email" dir="ltr" className="text-start" defaultValue={v.email} aria-invalid={bad('email')} /></Field>
      <Field label={d.team.username}><Input name="username" dir="ltr" autoCapitalize="none" autoComplete="off" className="text-start" defaultValue={v.username} required aria-invalid={bad('username')} /></Field>
      <Field label={d.team.password}><PasswordInput name="password" autoComplete="new-password" aria-label={d.team.password} show={d.auth.showPassword} hide={d.auth.hidePassword} required minLength={8} aria-invalid={bad('password')} /></Field>
      <Field label={d.team.phone}><Input name="phone" type="tel" dir="ltr" className="text-start" defaultValue={v.phone} aria-invalid={bad('phone')} /></Field>
      <Field label={d.team.role} hint={d.team.roleHelp}>
        <Select name="role" defaultValue={v.role ?? 'ops'}>{ROLES.map((r) => <option key={r} value={r}>{d.roles[r]}</option>)}</Select>
      </Field>
      <div><SubmitButton pending={pending} variant="accent" icon="plus">{d.team.add}</SubmitButton></div>
    </form>
  );
}

/** Admin edits one staff member's name, work email, sign-in name and mobile. */
export function StaffDetailsForm({ d, locale, user }: { d: StaffDict; locale: string; user: { id: string; name: string; email: string | null; phone: string | null; username: string | null } }) {
  const [state, action, pending] = useFormAction<TeamState>(staffDetailsAction, null);
  const v = state?.values ?? {};
  const bad = (f: string) => state?.field === f;
  return (
    <form onSubmit={action} className="grid gap-5 sm:grid-cols-2" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={user.id} />
      {state?.ok && <div className="sm:col-span-2"><Alert tone="success">{state.ok}</Alert></div>}
      {state?.error && <div className="sm:col-span-2"><Alert>{state.error}</Alert></div>}
      <Field label={d.team.name}><Input name="name" defaultValue={v.name ?? user.name} required aria-invalid={bad('name')} /></Field>
      <Field label={d.team.username}><Input name="username" dir="ltr" autoCapitalize="none" autoComplete="off" className="text-start" defaultValue={v.username ?? user.username ?? ''} required aria-invalid={bad('username')} /></Field>
      <Field label={d.team.email}><Input name="email" type="email" dir="ltr" className="text-start" defaultValue={v.email ?? user.email ?? ''} aria-invalid={bad('email')} /></Field>
      <Field label={d.team.phone}><Input name="phone" type="tel" dir="ltr" className="text-start" defaultValue={v.phone ?? user.phone ?? ''} aria-invalid={bad('phone')} /></Field>
      <div className="sm:col-span-2"><SubmitButton pending={pending} variant="accent" icon={false}>{d.team.save}</SubmitButton></div>
    </form>
  );
}

/** Role change + disable / enable for one staff row. */
export function StaffRowActions({ d, locale, id, role, status }: { d: StaffDict; locale: string; id: string; role: string; status: string }) {
  const [state, action, pending] = useFormAction<TeamState>(staffCommandAction, null);
  const active = status === 'active';
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <form onSubmit={action} className="flex items-center gap-2">
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="cmd" value="role" />
          <Select name="role" defaultValue={role} aria-label={d.team.role} className="h-10 w-40 text-sm">{ROLES.map((r) => <option key={r} value={r}>{d.roles[r]}</option>)}</Select>
          <SubmitButton pending={pending} size="sm" variant="outline" icon={false}>{d.team.changeRole}</SubmitButton>
        </form>
        <form onSubmit={action}>
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="cmd" value={active ? 'disable' : 'enable'} />
          <SubmitButton pending={pending} size="sm" variant={active ? 'danger' : 'primary'} icon={active ? 'lock' : 'check'}>{active ? d.team.disable : d.team.enable}</SubmitButton>
        </form>
      </div>
      {state?.error && <p className="text-xs text-accent-text">{state.error}</p>}
    </div>
  );
}

/** Sales manager flag + commission rate for one sales employee (admins only). */
export function StaffSalesForm({ t, locale, id, teamLead, commissionRate }: { t: PerfDict['staff']; locale: string; id: string; teamLead: boolean; commissionRate: string }) {
  const [state, action, pending] = useFormAction<TeamState>(staffSalesAction, null);
  return (
    <div className="flex flex-col gap-1">
      <form onSubmit={action} className="flex flex-col items-start gap-3 [&>label]:w-full" noValidate>
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="id" value={id} />
        <Checkbox name="teamLead" defaultChecked={teamLead} label={t.teamLead} className="h-10" />
        <Field label={t.rate}><Input name="commissionRate" type="number" step="0.01" defaultValue={String(Number(commissionRate))} aria-invalid={state?.field === 'commissionRate'} required /></Field>
        <SubmitButton pending={pending} size="sm" variant="outline" icon={false}>{t.save}</SubmitButton>
      </form>
      {state?.ok && <p className="text-xs text-muted">{state.ok}</p>}
      {state?.error && <p className="text-xs text-accent-text">{state.error}</p>}
    </div>
  );
}

/** Commission rate of one sales employee, edited in the commissions table (accountant and admin). */
export function StaffRateForm({ t, locale, id, commissionRate }: { t: PerfDict['staff']; locale: string; id: string; commissionRate: string }) {
  const [state, action, pending] = useFormAction<TeamState>(staffRateAction, null);
  return (
    <div className="flex flex-col gap-1">
      <form onSubmit={action} className="flex items-center gap-2" noValidate>
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="id" value={id} />
        <Input name="commissionRate" type="number" step="0.01" min="0" max="100" defaultValue={String(Number(commissionRate))} aria-label={t.rate} title={t.rate} aria-invalid={state?.field === 'commissionRate'} className="h-10 w-24 text-sm" required />
        <SubmitButton pending={pending} size="sm" variant="outline" icon={false}>{t.save}</SubmitButton>
      </form>
      {state?.ok && <p className="text-xs text-muted">{state.ok}</p>}
      {state?.error && <p className="text-xs text-accent-text">{state.error}</p>}
    </div>
  );
}
