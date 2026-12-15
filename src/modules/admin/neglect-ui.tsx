'use client';

import { SubmitButton, useFormAction } from '@/ui/client';
import { sendSummaryToMeAction, type DigestState } from './digest-actions';

/** "Send today's summary to me now": the result shows as a toast (useFormAction). */
export function SendSummaryButton({ locale, label, busy }: { locale: string; label: string; busy: string }) {
  const [, action, pending] = useFormAction<DigestState>(sendSummaryToMeAction, null);
  return (
    <form onSubmit={action}>
      <input type="hidden" name="locale" value={locale} />
      <SubmitButton pending={pending} variant="outline" size="sm" icon="mail">{pending ? busy : label}</SubmitButton>
    </form>
  );
}
