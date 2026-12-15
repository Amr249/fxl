'use client';

// Small pieces shared by the request forms (client side).
import Link from '@/ui/link';
import type { ReactNode } from 'react';
import { Choice, cx, type IconName } from '@/ui';
import { SubmitButton } from '@/ui/client';
import type { FormState } from './actions';
import { dict } from './i18n';

/** A labelled group for radio cards (not a <label>, since the cards hold their own labels). */
export function Group({ label, error, hint, children, className }: { label: string; error?: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cx('flex flex-col gap-2', className)}>
      <span className="text-sm text-ink">{label}</span>
      {children}
      {hint && !error && <span className="text-xs leading-relaxed text-muted">{hint}</span>}
      {error && <span className="text-xs text-accent-text">{error}</span>}
    </div>
  );
}

/** Design-system radio cards that also report the picked value (for fields that change the rest of the form). */
export function PickChoice({ name, options, value, onPick, cols = 2 }: {
  name: string; options: { value: string; label: string; hint?: string; icon?: IconName }[]; value?: string; onPick?: (v: string) => void; cols?: 1 | 2 | 3 | 4;
}) {
  return (
    <div onChange={(e) => { const el = e.target as HTMLInputElement; if (el.name === name) onPick?.(el.value); }}>
      <Choice name={name} options={options} defaultValue={value} cols={cols} />
    </div>
  );
}

/**
 * Set when FXL staff fill the form for a customer (staff console): the form posts to `action` with the customer's id,
 * uploads are stored for that customer, and the footer has one button.
 */
export type StaffMode = {
  customerId: string; cancelHref: string; ackLabel: string; submitLabel: string;
  action: (s: FormState, fd: FormData) => Promise<FormState>;
};

/**
 * Footer of every request form: prohibited-goods confirmation, cancel, save draft (outline), send for pricing (accent).
 * The confirmation is only required when sending (schema `base.prohibitedAck`); the link opens the website's list.
 */
export function FormFooter({ locale, pending, errors, staff }: { locale: string; pending: boolean; errors?: Record<string, string>; staff?: StaffMode }) {
  const t = dict(locale).common;
  const bad = errors?.prohibitedAck;
  // Staff entering the order for a customer: the tick records what the customer said, nothing is saved as a draft.
  if (staff) return (
    <div className="flex flex-col gap-4 border-t border-line pt-6">
      <input type="hidden" name="customerId" value={staff.customerId} />
      <label className="flex items-start gap-3 rounded-xs bg-bg p-4 text-sm leading-relaxed text-ink">
        <input type="checkbox" name="prohibitedAck" value="on" className="mt-1 size-4 shrink-0 accent-primary" />
        <span>{staff.ackLabel}</span>
      </label>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Link href={staff.cancelHref} className="py-3 text-center text-sm text-muted hover:text-primary">{t.cancel}</Link>
        <SubmitButton name="intent" value="submit" variant="accent" icon="send" pending={pending} full>{staff.submitLabel}</SubmitButton>
      </div>
    </div>
  );
  return (
    <div className="flex flex-col gap-4 border-t border-line pt-6">
      <label className={cx('flex items-start gap-3 rounded-xs p-4 text-sm leading-relaxed text-ink', bad ? 'bg-danger-tint' : 'bg-bg')}>
        <input type="checkbox" name="prohibitedAck" value="on" className="mt-1 size-4 shrink-0 accent-primary" aria-invalid={!!bad} />
        <span>
          {t.prohibitedBefore}<a href={`/api/go/prohibited?locale=${locale}`} target="_blank" rel="noopener" className="text-primary underline underline-offset-4 hover:text-accent-text">{t.prohibitedLink}</a>{t.prohibitedAfter}
          {bad && <span className="mt-1 block text-xs text-accent-text">{bad}</span>}
        </span>
      </label>
      <p className="text-xs leading-relaxed text-muted">{t.draftHint}</p>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Link href={`/${locale}/orders`} className="py-3 text-center text-sm text-muted hover:text-primary">{t.cancel}</Link>
        <div className="flex flex-col gap-3 sm:flex-row">
          <SubmitButton name="intent" value="draft" variant="outline" icon="document" pending={pending} full>{t.saveDraft}</SubmitButton>
          <SubmitButton name="intent" value="submit" variant="accent" icon="send" pending={pending} full>{t.send}</SubmitButton>
        </div>
      </div>
    </div>
  );
}
