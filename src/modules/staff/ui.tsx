import Link from 'next/link';
import type { ReactNode } from 'react';
import { fill } from '@/lib/i18n';
import { cx, EmptyState, Icon, type IconName } from '@/ui';
import type { StaffDict } from './i18n';

/** Previous / next pager for staff lists. `href(p)` builds the link for page p (keeps the filters). */
export function Pager({ d, page, total, size, href }: { d: StaffDict; page: number; total: number; size: number; href: (p: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / size));
  const btn = (on: boolean) => cx('inline-flex h-10 items-center gap-2 rounded-xs px-4 text-sm', on ? 'bg-bg text-ink hover:bg-tint hover:text-primary' : 'pointer-events-none bg-bg text-muted opacity-50');
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4 text-sm text-muted sm:px-6">
      <span>{fill(d.pager.total, { n: total })} · {fill(d.pager.of, { p: page, n: pages })}</span>
      <div className="flex gap-2">
        <Link aria-disabled={page <= 1} href={href(Math.max(1, page - 1))} className={btn(page > 1)}><Icon name="chevron-right" size={16} className="ltr:rotate-180" />{d.pager.prev}</Link>
        <Link aria-disabled={page >= pages} href={href(Math.min(pages, page + 1))} className={btn(page < pages)}>{d.pager.next}<Icon name="chevron-left" size={16} className="ltr:rotate-180" /></Link>
      </div>
    </div>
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
  const rtf = new Intl.RelativeTimeFormat(locale === 'en' ? 'en' : 'ar-u-nu-latn', { numeric: 'auto', style: 'short' });
  if (mins < 60) return rtf.format(-mins, 'minute');
  if (mins < 48 * 60) return rtf.format(-Math.round(mins / 60), 'hour');
  return rtf.format(-Math.round(mins / 1440), 'day');
}
