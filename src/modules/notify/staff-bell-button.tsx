'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/ui';
import { toast } from '@/ui/toast';

const EVERY = 30_000;

/** The bell in the console header. While the page is in view it asks for news every 30 seconds and shows a new notification on screen. */
export function StaffBell({ locale, initial, title, open }: { locale: string; initial: number; title: string; open: string }) {
  const [live, setLive] = useState<{ from: number; n: number } | null>(null);
  const last = useRef<number | null>(null); // the newest notification already known; null until the first answer
  // a newer number from the server (the page was opened again) wins over the last answer
  const unread = live && live.from === initial ? live.n : initial;

  useEffect(() => {
    let stop = false;
    const ask = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const r = await fetch(`/api/staff/bell?locale=${locale}&after=${last.current ?? 0}`, { cache: 'no-store' });
        if (!r.ok || stop) return;
        const d = (await r.json()) as { unread: number; id: number; text: string | null; path?: string | null };
        if (last.current !== null && d.id > last.current && d.text) toast('success', d.text, d.path ? `/${locale}/${d.path}` : undefined);
        last.current = Math.max(last.current ?? 0, d.id);
        setLive({ from: initial, n: d.unread });
      } catch { /* offline: the next round tries again */ }
    };
    void ask();
    const t = setInterval(ask, EVERY);
    document.addEventListener('visibilitychange', ask);
    return () => { stop = true; clearInterval(t); document.removeEventListener('visibilitychange', ask); };
  }, [locale, initial]);

  return (
    <a href={`/${locale}/staff/notifications`} aria-label={open.replace('{n}', String(unread))} title={title}
      className="relative grid size-10 shrink-0 place-items-center rounded-xs border border-line text-ink hover:bg-tint hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">
      <Icon name="bell" />
      {unread > 0 && <span aria-hidden className="absolute -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] leading-none text-white [inset-inline-end:-6px]">{unread > 99 ? '99+' : unread}</span>}
    </a>
  );
}
