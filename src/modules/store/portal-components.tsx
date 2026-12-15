'use client';

import { useState } from 'react';
import { fill } from '@/lib/i18n';
import { Alert, Field, Icon, Input, Textarea, cx } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { requestQuoteAction, type QuoteFormState } from './portal-actions';
import type { StoreDict } from './portal-i18n';

/** Product pictures: the chosen one large, the rest as thumbnails under it. */
export function Gallery({ images, alt, t }: { images: string[]; alt: string; t: StoreDict }) {
  const [i, setI] = useState(0);
  const cur = images[Math.min(i, images.length - 1)];
  if (!cur) {
    return (
      <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-xs bg-bg text-muted">
        <Icon name="container" size={36} /><span className="text-sm">{t.noImage}</span>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <a href={cur} target="_blank" rel="noopener" className="block overflow-hidden rounded-xs bg-bg">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={cur} alt={alt} className="max-h-[80vh] w-full object-contain" />
      </a>
      {images.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {images.map((src, n) => (
            <button key={src + n} type="button" onClick={() => setI(n)} aria-label={fill(t.image, { n: n + 1 })} aria-current={n === i ? 'true' : undefined}
              className={cx('size-16 overflow-hidden rounded-xs border-2 bg-bg transition-colors sm:size-20', n === i ? 'border-accent' : 'border-transparent hover:border-line')}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" loading="lazy" className="size-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Quantity + optional note. While the customer has an open request on the product, a notice stands in for the fields. */
export function QuoteForm({ t, locale, slug, hasOpen, staff }: {
  t: StoreDict; locale: string; slug: string; hasOpen: boolean;
  /** An employee sending the request for this customer. */
  staff?: { customerId: string; action: (s: QuoteFormState, fd: FormData) => Promise<QuoteFormState> };
}) {
  const [state, onSubmit, pending] = useFormAction<QuoteFormState>(staff?.action ?? requestQuoteAction, null);
  const fe = state?.fieldErrors ?? {};
  if (hasOpen) return <Alert tone={state?.ok ? 'success' : 'info'}>{state?.ok ?? t.openRequest}</Alert>;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="slug" value={slug} />
      {staff && <input type="hidden" name="customerId" value={staff.customerId} />}
      {state?.error && !Object.keys(fe).length && <Alert>{state.error}</Alert>}
      <Field label={t.quantity} error={fe.quantity}>
        <Input type="number" name="quantity" defaultValue="1" maxLength={9} required aria-invalid={fe.quantity ? true : undefined} />
      </Field>
      <Field label={t.note} optional={t.optional} error={fe.note}>
        <Textarea name="note" maxLength={1000} placeholder={t.notePlaceholder} aria-invalid={fe.note ? true : undefined} />
      </Field>
      <SubmitButton variant="accent" icon="send" full pending={pending}>{t.send}</SubmitButton>
    </form>
  );
}
