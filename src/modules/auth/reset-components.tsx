'use client';

import Link from '@/ui/link';
import { useFormAction } from '@/ui/client';
import { AuthField, AuthHeader, AuthInput, AuthPassword, AuthSubmit, Status } from './components';
import { requestResetLinkAction, resetPasswordAction, type ResetState } from './reset-actions';
import type { ResetDict } from './reset-i18n';

type Kind = 'customer' | 'staff';
type Pw = { show: string; hide: string };
const linkCls = 'text-[13px] text-primary underline underline-offset-4';
const signIn = (kind: Kind, locale: string) => (kind === 'staff' ? `/${locale}/staff/sign-in` : `/${locale}/sign-in`);
const forgot = (kind: Kind, locale: string) => (kind === 'staff' ? `/${locale}/staff/forgot-password` : `/${locale}/forgot-password`);

/** Step 1: email or number (customers) or username / work email (staff) → a link by email. */
export function ForgotLinkForm({ r, kind, locale, label, identifier }: { r: ResetDict; kind: Kind; locale: string; label: string; identifier?: string }) {
  const [state, onSubmit, pending] = useFormAction<ResetState>(requestResetLinkAction, null);
  if (state?.sent) {
    return (
      <>
        <AuthHeader label={label} title={r.sentTitle} />
        <div className="grid gap-4">
          <p className="m-0 rounded-xs bg-tint px-4 py-3 text-[14px] leading-relaxed text-primary" role="status">{r.sent}</p>
          <p className="m-0 text-[13px] leading-relaxed text-body">{kind === 'staff' ? r.staffNoEmail : r.noEmail}</p>
          <Link className={linkCls} href={signIn(kind, locale)}>{r.back}</Link>
        </div>
      </>
    );
  }
  return (
    <>
      <AuthHeader label={label} title={r.forgotTitle} sub={kind === 'staff' ? r.staffForgotSub : r.forgotSub} />
      <form onSubmit={onSubmit} className="grid gap-4" noValidate>
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="kind" value={kind} />
        <AuthField label={kind === 'staff' ? r.staffIdentifier : r.identifier}>
          <AuthInput name="identifier" defaultValue={state?.values?.identifier ?? identifier} autoComplete="username" autoCapitalize="none" dir="ltr" className="text-start" required />
        </AuthField>
        <AuthSubmit pending={pending}>{r.send}</AuthSubmit>
        {state?.error && <Status error>{state.error}</Status>}
        <Link className={linkCls} href={signIn(kind, locale)}>{r.back}</Link>
      </form>
    </>
  );
}

/** Step 2: the page the emailed link opens. */
export function NewPasswordForm({ r, kind, locale, label, token, valid, pw }: { r: ResetDict; kind: Kind; locale: string; label: string; token: string; valid: boolean; pw: Pw }) {
  const [state, onSubmit, pending] = useFormAction<ResetState>(resetPasswordAction, null);
  if (!valid) {
    return (
      <>
        <AuthHeader label={label} title={r.badTitle} />
        <div className="grid gap-4">
          <Status error>{r.bad}</Status>
          <Link className={linkCls} href={forgot(kind, locale)}>{r.again}</Link>
        </div>
      </>
    );
  }
  return (
    <>
      <AuthHeader label={label} title={r.newTitle} sub={r.newSub} />
      <form onSubmit={onSubmit} className="grid gap-4" noValidate>
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="kind" value={kind} />
        <input type="hidden" name="token" value={token} />
        <AuthField label={r.password}>
          <AuthPassword name="password" autoComplete="new-password" show={pw.show} hide={pw.hide} required minLength={8} />
        </AuthField>
        <AuthSubmit pending={pending}>{r.save}</AuthSubmit>
        {state?.error && <Status error>{state.error}</Status>}
      </form>
    </>
  );
}

/** Shown on the sign-in page after a reset (?reset=1). */
export const ResetDone = ({ text }: { text: string }) => <p className="m-0 mb-4 rounded-xs bg-tint px-4 py-3 text-[13px] leading-relaxed text-primary" role="status">{text}</p>;
