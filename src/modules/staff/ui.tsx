import Link from '@/ui/link';
import type { ReactNode } from 'react';
import { fill } from '@/lib/i18n';
import { cx, EmptyState, Icon, type IconName } from '@/ui';
import type { StaffDict } from './i18n';

/**
 * Previous / next pager under every table and list (20 rows a page). `href(p)` builds the link for page p and keeps
 * the filters. Shows "showing X to Y of N" and the page number; renders nothing when everything fits on one page.
 * The arrows follow the reading direction: the Icon mirrors chevrons in RTL, so "previous" always points to the start side.
 */
export function Pager({ d, page, total, size, href }: { d: { pager: StaffDict['pager'] }; page: number; total: number; size: number; href: (p: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages <= 1) return null;
  const cur = Math.min(Math.max(1, page), pages);
  const from = (cur - 1) * size + 1;
  const to = Math.min(total, cur * size);
  const cls = 'inline-flex h-10 items-center gap-2 rounded-xs bg-bg px-4 text-sm';
  const on = cx(cls, 'text-ink hover:bg-tint hover:text-primary');
  const off = cx(cls, 'cursor-default text-muted opacity-50');
  const prev = <><Icon name="chevron-left" size={16} />{d.pager.prev}</>;
  const next = <>{d.pager.next}<Icon name="chevron-right" size={16} /></>;
  return (
    <nav aria-label={d.pager.label} className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4 text-sm text-muted sm:px-6">
      <span aria-live="polite">{fill(d.pager.range, { from, to, n: total })} · <span aria-current="page">{fill(d.pager.of, { p: cur, n: pages })}</span></span>
      <div className="flex gap-2">
        {cur > 1 ? <Link rel="prev" href={href(cur - 1)} className={on}>{prev}</Link> : <span aria-disabled="true" className={off}>{prev}</span>}
        {cur < pages ? <Link rel="next" href={href(cur + 1)} className={on}>{next}</Link> : <span aria-disabled="true" className={off}>{next}</span>}
      </div>
    </nav>
  );
}

/** Compact list of queue items inside a Card. */
export function QueueList({ items, empty, icon = 'package' }: {
  items: { key: string; href: string; title: ReactNode; meta?: ReactNode; side?: ReactNode }[]; empty: string; icon?: IconName;
}) {
  if (!items.length) return <EmptyState title={empty} icon={icon} />;
  return (
    <ul className="flex flex-col">
      {items.map((i) => (
        <li key={i.key} className="border-b border-line last:border-0">
          <Link href={i.href} className="flex items-center gap-3 px-1 py-3 hover:bg-bg">
            <span className="grid size-9 shrink-0 place-items-center rounded-xs bg-bg text-primary"><Icon name={icon} size={18} /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] text-ink">{i.title}</span>
              {i.meta && <span className="block truncate text-xs text-muted">{i.meta}</span>}
            </span>
            {i.side && <span className="shrink-0 text-xs">{i.side}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** "3 days" / "5 h" since a date, Latin digits. */
export function since(d: Date | string | null | undefined, locale: string) {
  if (!d) return '—';
  const mins = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60_000));
  const rtf = new Intl.RelativeTimeFormat(locale !== 'ar' ? 'en' : 'ar-u-nu-latn', { numeric: 'auto', style: 'short' });
  if (mins < 60) return rtf.format(-mins, 'minute');
  if (mins < 48 * 60) return rtf.format(-Math.round(mins / 60), 'hour');
  return rtf.format(-Math.round(mins / 1440), 'day');
}
