'use client';

import { useEffect, useRef } from 'react';
import { Alert, Field, Input, Select } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { addStaffAction, staffCommandAction, type TeamState } from './actions';
import type { StaffDict } from './i18n';

const ROLES = ['admin', 'ops', 'finance', 'support'] as const;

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
      <Field label={d.team.email}><Input name="email" type="email" dir="ltr" className="text-start" defaultValue={v.email} required aria-invalid={bad('email')} /></Field>
      <Field label={d.team.phone} hint="+9665XXXXXXXX · 05XXXXXXXX"><Input name="phone" type="tel" dir="ltr" className="text-start" defaultValue={v.phone} aria-invalid={bad('phone')} /></Field>
      <Field label={d.team.role} hint={d.team.roleHelp}>
        <Select name="role" defaultValue={v.role ?? 'ops'}>{ROLES.map((r) => <option key={r} value={r}>{d.roles[r]}</option>)}</Select>
      </Field>
      <div><SubmitButton pending={pending} variant="accent" icon="plus">{d.team.add}</SubmitButton></div>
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
