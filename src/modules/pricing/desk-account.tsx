'use client';

import { Input } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { PasswordInput } from '@/ui/password';
import { deskPasswordAction, deskUsernameAction, type PricingState } from './actions';

type T = { username: string; next: string; show: string; hide: string; save: string; setPassword: string };
const Note = ({ state }: { state: PricingState }) => (
  <>
    {state?.ok && <p className="text-xs text-muted">{state.ok}</p>}
    {state?.error && <p className="text-xs text-accent-text">{state.error}</p>}
  </>
);

/** The price updater's own username: same form as every employee's settings page, in the desk's language. */
export function DeskUsernameForm({ t, locale, username }: { t: T; locale: string; username: string }) {
  const [state, action, pending] = useFormAction<PricingState>(deskUsernameAction, null);
  return (
    <form onSubmit={action} className="flex flex-col gap-3">
      <input type="hidden" name="locale" value={locale} />
      <div className="flex items-center gap-2">
        <Input name="username" defaultValue={username} dir="ltr" autoCapitalize="none" autoComplete="username" aria-label={t.username} className="h-10 flex-1 text-start text-sm" required />
        <SubmitButton pending={pending} size="sm" variant="outline" icon={false}>{t.save}</SubmitButton>
      </div>
      <Note state={state} />
    </form>
  );
}

export function DeskPasswordForm({ t, locale }: { t: T; locale: string }) {
  const [state, action, pending] = useFormAction<PricingState>(deskPasswordAction, null);
  return (
    <form onSubmit={action} className="flex flex-col gap-3">
      <input type="hidden" name="locale" value={locale} />
      <div className="flex items-center gap-2">
        <PasswordInput name="password" autoComplete="new-password" placeholder={t.next} aria-label={t.next} show={t.show} hide={t.hide} className="h-10 flex-1" required minLength={8} />
        <SubmitButton pending={pending} size="sm" variant="outline" icon={false}>{t.setPassword}</SubmitButton>
      </div>
      <Note state={state} />
    </form>
  );
}
