'use client';

import { useRouter } from 'next/navigation';
import { useRef, useTransition, type ReactNode } from 'react';

/**
 * A filter form with no submit button: the list updates as soon as a dropdown changes, and shortly after the
 * person stops typing in a text box. It puts the fields in the address (?q=…&status=…), leaving out empty ones,
 * so the page stays a plain server-rendered list and the link can be shared.
 */
export function LiveFilter({ action, className, children, clear }: { action: string; className?: string; children: ReactNode; clear?: { label: string; className?: string } | false }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [busy, start] = useTransition();

  const go = () => {
    if (!form.current) return;
    const qs = new URLSearchParams();
    for (const [k, v] of new FormData(form.current)) if (typeof v === 'string' && v.trim()) qs.set(k, v.trim());
    const s = qs.toString();
    start(() => router.replace(`${action}${s ? `?${s}` : ''}`, { scroll: false }));
  };
  const soon = (ms: number) => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(go, ms); };

  // Empties every field, then shows the whole list. A plain link would leave the old values in the boxes.
  const reset = () => {
    for (const el of Array.from(form.current?.elements ?? [])) if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) el.value = '';
    soon(0);
  };

  return (
    <form ref={form} action={action} className={className} aria-busy={busy}
      onSubmit={(e) => { e.preventDefault(); soon(0); }}
      onChange={(e) => soon((e.target as HTMLElement).tagName === 'SELECT' ? 0 : 350)}>
      {children}
      {clear && <button type="button" onClick={reset} className={clear.className}>{clear.label}</button>}
    </form>
  );
}
