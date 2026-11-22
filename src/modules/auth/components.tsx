'use client';

// Sign-in screens styled exactly like the website's login page (ciketo-clone/login.html + login.css):
// small 13px labels, 49px filled fields, a full-width 50px purple button, muted 13px status lines.
import Link from 'next/link';
import { useActionState, type ComponentProps, type ReactNode } from 'react';
import type { Dict } from '@/lib/i18n';
import { fill } from '@/lib/i18n';
import { cx, Icon } from '@/ui';
import { OtpInput, useFormAction, useCountdown } from '@/ui/client';
import { resendAction, signInAction, signUpAction, verifyAction, type FormState } from './actions';
import { dict } from './i18n';

type Act = (s: FormState, fd: FormData) => Promise<FormState>;

// ---------------------------------------------------------------- website login parts
export function AuthHeader({ label, title, sub }: { label: string; title: string; sub?: ReactNode }) {
  return (
    <header className="mb-6">
      <p className="flex items-center gap-2.5 text-[13px] leading-snug text-body"><span aria-hidden="true" className="size-2 shrink-0 bg-accent" />{label}</p>
      <h1 className="mt-3 text-[clamp(28px,3vw,42px)] leading-[1.3] font-bold text-ink">{title}</h1>
      {sub && <p className="mt-3 text-[13px] leading-relaxed text-muted">{sub}</p>}
    </header>
  );
}

const inputCls = 'w-full min-h-[49px] rounded-xs border border-transparent bg-bg px-4 text-[14px] text-ink placeholder:text-muted focus:border-primary focus:bg-white focus:outline-none aria-[invalid=true]:border-accent-text aria-[invalid=true]:bg-danger-tint';

function AuthField({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="grid gap-2">
      <span className="text-[13px] text-body">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}
const AuthInput = ({ className, ...p }: ComponentProps<'input'>) => <input className={cx(inputCls, className)} {...p} />;

function AuthSubmit({ children, pending }: { children: ReactNode; pending: boolean }) {
  return (
    <button type="submit" disabled={pending} aria-busy={pending}
      className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xs bg-primary text-[14px] text-white transition-colors hover:bg-primary-deep disabled:cursor-default disabled:opacity-55">
      {pending && <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />}
      {children}
    </button>
  );
}

const Status = ({ children, error }: { children: ReactNode; error?: boolean }) => (
  <p role={error ? 'alert' : 'status'} className={cx('m-0 text-[13px] leading-relaxed', error ? 'text-accent-text' : 'text-muted')}>{children}</p>
);

/** WhatsApp / email switch in the same filled style as the fields. */
function ChannelSwitch({ t, value }: { t: Dict; value?: string }) {
  const opts = [{ v: 'whatsapp', label: t.auth.whatsapp, icon: 'chat' as const }, { v: 'email', label: t.auth.email, icon: 'mail' as const }];
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-[13px] text-body">{t.auth.channel}</legend>
      <div className="grid grid-cols-2 gap-1 rounded-xs bg-bg p-1">
        {opts.map((o) => (
          <label key={o.v} className="flex min-h-[41px] cursor-pointer items-center justify-center gap-2 rounded-xs text-[14px] text-body transition-colors has-[:checked]:bg-white has-[:checked]:text-primary has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent">
            <input type="radio" name="channel" value={o.v} defaultChecked={(value ?? 'whatsapp') === o.v} className="sr-only" />
            <Icon name={o.icon} size={18} className="max-lg:hidden" />{o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const linkCls = 'text-primary underline underline-offset-4';

// ---------------------------------------------------------------- forms
/** Identifier + channel → code. Used by the customer sign-in and the staff sign-in. */
export function OtpRequestForm({ t, locale, action, label, title, idLabel, idHint, footer, initial }: {
  t: Dict; locale: string; action: Act; label: string; title: string; sub?: string; idLabel: string; idHint: string; footer?: ReactNode;
  initial?: FormState;
}) {
  const [state, onSubmit, pending] = useFormAction<FormState>(action, initial ?? null);
  const v = state?.values ?? {};
  return (
    <>
      <AuthHeader label={label} title={title} />
      <form onSubmit={onSubmit} className="grid gap-4" noValidate>
        <input type="hidden" name="locale" value={locale} />
        <AuthField label={idLabel} hint={idHint}>
          <AuthInput name="identifier" defaultValue={v.identifier} autoComplete="username" dir="ltr" className="text-start" required aria-invalid={state?.field === 'identifier'} />
        </AuthField>
        <ChannelSwitch t={t} value={v.channel} />
        <AuthSubmit pending={pending}>{t.auth.sendCode}</AuthSubmit>
        {state?.error ? <Status error>{state.error}</Status> : <Status>{dict(locale).noPassword}</Status>}
        {footer}
      </form>
    </>
  );
}

export function SignInForm({ t, locale, initial }: { t: Dict; locale: string; initial?: FormState }) {
  const a = dict(locale);
  return (
    <OtpRequestForm
      t={t} locale={locale} action={signInAction} label={a.label} title={a.signInTitle} initial={initial}
      idLabel={t.auth.identifier} idHint={t.auth.identifierHint}
      footer={<p className="m-0 text-[13px] text-body">{t.auth.noAccount} <Link className={linkCls} href={`/${locale}/sign-up`}>{t.auth.createAccount}</Link></p>}
    />
  );
}

export function SignUpForm({ t, locale }: { t: Dict; locale: string }) {
  const [state, action, pending] = useFormAction<FormState>(signUpAction, null);
  const v = state?.values ?? {};
  const bad = (f: string) => state?.field === f;
  const a = dict(locale);
  return (
    <>
      <AuthHeader label={a.label} title={a.signUpTitle} />
      <form onSubmit={action} className="grid gap-4" noValidate>
        <input type="hidden" name="locale" value={locale} />
        <AuthField label={t.auth.fullName}>
          <AuthInput name="fullName" defaultValue={v.fullName} autoComplete="name" required aria-invalid={bad('fullName')} />
        </AuthField>
        <div className="grid gap-4 sm:grid-cols-2">
          <AuthField label={t.auth.country}>
            <select name="country" defaultValue={v.country ?? 'SA'} className={inputCls}>
              {(['SA', 'SD', 'AE', 'KW', 'OM', 'CN'] as const).map((c) => <option key={c} value={c}>{t.countries[c]}</option>)}
            </select>
          </AuthField>
          <AuthField label={t.auth.mobile}>
            <AuthInput name="phone" type="tel" defaultValue={v.phone} autoComplete="tel" dir="ltr" className="text-start" placeholder="05XXXXXXXX" required aria-invalid={bad('phone')} />
          </AuthField>
        </div>
        <AuthField label={t.auth.emailAddr}>
          <AuthInput name="email" type="email" defaultValue={v.email} autoComplete="email" dir="ltr" className="text-start" required aria-invalid={bad('email')} />
        </AuthField>
        <AuthField label={`${t.auth.company} (${t.common.optional})`}>
          <AuthInput name="companyName" defaultValue={v.companyName} autoComplete="organization" />
        </AuthField>
        <ChannelSwitch t={t} value={v.channel} />
        <AuthSubmit pending={pending}>{t.auth.sendCode}</AuthSubmit>
        {state?.error && <Status error>{state.error}</Status>}
        <p className="m-0 text-[13px] text-body">{t.auth.haveAccount} <Link className={linkCls} href={`/${locale}/sign-in`}>{t.auth.signIn}</Link></p>
      </form>
    </>
  );
}

/** Six-digit code screen with resend + other channel. Used by the customer and the staff verify pages. */
export function VerifyPanel({ t, locale, channel, sub, sentAt, devCode, resendAfter, verify, resend, backHref, backLabel, label, title }: {
  t: Dict; locale: string; channel: 'whatsapp' | 'email'; sub: ReactNode; sentAt: string; devCode?: string; resendAfter: number;
  verify: Act; resend: Act; backHref: string; backLabel: string; label: string; title: string;
}) {
  const [state, action, pending] = useFormAction<FormState>(verify, null);
  const [rState, rAction, rPending] = useActionState<FormState, FormData>(resend, null);
  const left = useCountdown(sentAt, resendAfter);
  const other = channel === 'whatsapp' ? 'email' : 'whatsapp';
  const err = state?.error ?? rState?.error;
  const textBtn = 'inline-flex items-center gap-2 text-[13px] text-primary hover:underline underline-offset-4 disabled:text-muted disabled:no-underline';
  return (
    <>
      <AuthHeader label={label} title={title} sub={sub} />
      {devCode && <p className="mb-4 rounded-xs bg-tint px-4 py-3 text-[13px] text-primary">{t.auth.devCode} <bdi dir="ltr" className="tracking-widest text-ink">{devCode}</bdi></p>}
      <form onSubmit={action} className="grid gap-4">
        <input type="hidden" name="locale" value={locale} />
        <OtpInput key={state?.error ?? 'otp'} />
        <AuthSubmit pending={pending}>{t.auth.verify}</AuthSubmit>
        {err && <Status error>{err}</Status>}
      </form>
      <div className="mt-5 grid gap-2.5 border-t border-line pt-5">
        <form action={rAction}>
          <input type="hidden" name="locale" value={locale} />
          <button className={textBtn} disabled={left > 0 || rPending}><Icon name="clock" size={16} /><span suppressHydrationWarning>{left > 0 ? fill(t.auth.resendIn, { s: left }) : t.auth.resend}</span></button>
        </form>
        <form action={rAction}>
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="channel" value={other} />
          <button className={textBtn} disabled={left > 0 || rPending}>
            <Icon name={other === 'whatsapp' ? 'chat' : 'mail'} size={16} />{fill(t.auth.otherChannel, { c: other === 'whatsapp' ? t.auth.whatsapp : t.auth.email })}
          </button>
        </form>
        <Link href={backHref} className="inline-flex items-center gap-2 text-[13px] text-muted hover:text-primary"><Icon name="arrow-right" size={16} className="ltr:rotate-180" />{backLabel}</Link>
      </div>
    </>
  );
}

export function VerifyForm({ t, locale, channel, sentTo, sentAt, devCode, resendAfter }: {
  t: Dict; locale: string; channel: 'whatsapp' | 'email'; sentTo: string | null; sentAt: string; devCode?: string; resendAfter: number;
}) {
  const sub = sentTo
    ? <>{channel === 'whatsapp' ? t.auth.verifySentWa : t.auth.verifySentEmail} <bdi dir="ltr" className="text-ink">{sentTo}</bdi></>
    : t.auth.verifyGeneric;
  const a = dict(locale);
  return (
    <VerifyPanel
      t={t} locale={locale} channel={channel} sub={sub} sentAt={sentAt} devCode={devCode} resendAfter={resendAfter}
      verify={verifyAction} resend={resendAction} backHref={`/${locale}/sign-in`} backLabel={t.auth.changeId}
      label={a.label} title={a.verifyTitle}
    />
  );
}
