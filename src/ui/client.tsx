'use client';

import { startTransition, useActionState, useEffect, useRef, useState, type ComponentProps, type FormEvent } from 'react';
import { useFormStatus } from 'react-dom';
import Link from '@/ui/link';
import { usePathname } from 'next/navigation';
import { LANG_NAMES, LOCALES, type Locale } from '@/lib/i18n';
import { Button } from './index';
import { toast } from './toast';

/**
 * Server action without React 19's automatic form reset, so a validation error never wipes what the customer typed.
 * Returns [state, onSubmit, pending]; use `onSubmit` on the <form> instead of `action`.
 */
export function useFormAction<S>(fn: (s: Awaited<S>, fd: FormData) => Promise<S>, init: Awaited<S>) {
  const [state, action, pending] = useActionState<S, FormData>(fn, init);
  // Every action tells the user how it ended (see ./toast): the action's own message, or a general one.
  const run = useRef<{ pending: boolean; from: unknown; quiet: boolean }>({ pending: false, from: init, quiet: false });
  useEffect(() => {
    const r = run.current;
    if (!r.pending || pending) return;
    r.pending = false;
    const s = (state !== r.from ? state : null) as { ok?: unknown; error?: unknown; fieldErrors?: object; fields?: object; field?: unknown; missing?: unknown[] } | null;
    const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
    const invalid = !!s && !s.ok && (!!s.field || !!s.missing?.length || Object.keys(s.fieldErrors ?? {}).length > 0 || Object.keys(s.fields ?? {}).length > 0);
    if (s && (text(s.error) || invalid)) toast('error', text(s.error) ?? ({ en: 'Check the highlighted fields.', zh: '请检查标出的内容。' } as Record<string, string>)[window.location.pathname.slice(1, 3)] ?? 'راجع الحقول المحدّدة.');
    else if (s && text(s.ok)) toast('success', text(s.ok));
    else if (!r.quiet) toast('success');
  }, [pending, state]);
  // the form left the page while its action was running: the action moved on to the next page, so it worked
  useEffect(() => () => { const r = run.current; if (r.pending && !r.quiet) toast('success'); }, []);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // signing in moves to the next step by itself; only its errors need a message
    run.current = { pending: true, from: state, quiet: /\/(sign-in|sign-up|verify)(\/|$)/.test(window.location.pathname) };
    const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    // Arabic keyboards type ٠-٩ / ۰-۹; the portal stores and shows Latin digits only.
    for (const [k, v] of [...fd.entries()]) {
      if (typeof v === 'string' && /[٠-٩۰-۹]/.test(v)) {
        const all = fd.getAll(k).map((x) => (typeof x === 'string' ? x.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)) : x));
        fd.delete(k);
        all.forEach((x) => fd.append(k, x));
      }
    }
    startTransition(() => action(fd));
  };
  return [state, onSubmit, pending] as const;
}

/** Submit button that shows it is busy while the server action runs. */
export function SubmitButton({ children, pending: busy, ...p }: ComponentProps<typeof Button> & { pending?: boolean }) {
  const status = useFormStatus();
  const pending = busy ?? status.pending;
  return (
    <Button type="submit" disabled={pending || p.disabled} aria-busy={pending} {...p}>
      {pending ? <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : null}
      {children}
    </Button>
  );
}

/** Six boxes; accepts paste and SMS autofill; submits the form when complete. */
export function OtpInput({ name = 'code', autoSubmit = true }: { name?: string; autoSubmit?: boolean }) {
  const [digits, setDigits] = useState<string[]>(Array(6).fill(''));
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const hidden = useRef<HTMLInputElement>(null);

  useEffect(() => { refs.current[0]?.focus(); }, []);

  const set = (next: string[]) => {
    setDigits(next);
    const code = next.join('');
    if (code.length === 6 && autoSubmit) setTimeout(() => hidden.current?.form?.requestSubmit(), 0);
  };
  const put = (i: number, raw: string) => {
    const v = raw.replace(/\D/g, '');
    if (!v) return;
    const next = [...digits];
    for (let k = 0; k < v.length && i + k < 6; k++) next[i + k] = v[k];
    set(next);
    refs.current[Math.min(i + v.length, 5)]?.focus();
  };

  return (
    <div dir="ltr" className="mx-auto grid w-full max-w-[376px] grid-cols-[repeat(6,minmax(0,1fr))] gap-2">
      <input ref={hidden} type="hidden" name={name} value={digits.join('')} />
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          value={d}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={`Digit ${i + 1}`}
          maxLength={6}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            // a box that already holds a digit: keep only what was just typed
            const v = e.target.value;
            put(i, d && v.length > 1 && v.startsWith(d) ? v.slice(d.length) : v);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace') {
              e.preventDefault();
              const next = [...digits];
              if (next[i]) next[i] = ''; else if (i > 0) { next[i - 1] = ''; refs.current[i - 1]?.focus(); }
              setDigits(next);
            }
            if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
            if (e.key === 'ArrowRight' && i < 5) refs.current[i + 1]?.focus();
          }}
          onPaste={(e) => { e.preventDefault(); put(0, e.clipboardData.getData('text')); }}
          className="aspect-square h-auto w-full min-w-0 rounded-xs border border-line bg-white text-center text-2xl text-ink focus:border-primary focus:outline-none"
        />
      ))}
    </div>
  );
}

/** Same page in the other language. */
export function LangLink({ locale, locales = LOCALES, className }: { locale: string; label?: string; locales?: readonly Locale[]; className?: string }) {
  const path = usePathname();
  return (
    <span className="flex items-center gap-3">
      {locales.filter((l) => l !== locale).map((l) => (
        <Link key={l} lang={l} href={path.replace(/^\/(ar|en|zh)(?=\/|$)/, `/${l}`)} className={className}>{LANG_NAMES[l]}</Link>
      ))}
    </span>
  );
}

/** Seconds left until `from + seconds`, ticking. */
export function useCountdown(fromIso: string, seconds: number) {
  const calc = () => Math.max(0, Math.ceil(seconds - (Date.now() - new Date(fromIso).getTime()) / 1000));
  const [left, setLeft] = useState(calc);
  useEffect(() => {
    const t = setInterval(() => setLeft(calc()), 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromIso, seconds]);
  return left;
}
