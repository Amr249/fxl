import { fmtDate } from '@/lib/format';
import { Icon, cx } from '@/ui';
import type { Parts } from './i18n';
import { loadNotifyCtx } from './overrides';
import { describe } from './templates';

/** Sentence parts → text with codes and amounts isolated as LTR. */
export function RichText({ parts }: { parts: Parts }) {
  return <>{parts.map((x, i) => (typeof x === 'string' ? <span key={i}>{x}</span> : <bdi key={i} dir="ltr" className="text-ink">{x.c}</bdi>))}</>;
}

/** One row of the notification centre. A plain <a> (no prefetch): opening it marks the notification as read. */
export async function NotificationItem({ n, locale, unreadLabel }: { n: { id: number; type: string; payload: unknown; readAt: Date | null; createdAt: Date }; locale: string; unreadLabel: string }) {
  const d = describe(n.type, n.payload, locale, await loadNotifyCtx()); // the owner's texts and stage names, read once per request
  const unread = !n.readAt;
  return (
    <li>
      <a href={`/${locale}/notifications/${n.id}`} className={cx('group flex items-start gap-4 px-4 py-4 transition-colors sm:px-5', unread ? 'bg-tint/60 hover:bg-tint' : 'hover:bg-bg')}>
        <span className={cx('grid size-10 shrink-0 place-items-center rounded-xs', unread ? 'bg-primary text-white' : 'bg-bg text-primary')}><Icon name={d.icon} size={20} /></span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-[15px] text-ink">{d.title}</span>
            {unread && <span className="inline-flex items-center gap-1.5 rounded-full bg-danger-tint px-2 py-0.5 text-xs text-accent-text"><span className="size-1.5 rounded-full bg-current" />{unreadLabel}</span>}
          </span>
          <span className="text-sm leading-relaxed text-body"><RichText parts={d.parts} /></span>
          <span className="text-xs text-muted">{fmtDate(n.createdAt, locale, true)}</span>
        </span>
        <Icon name="arrow-up-right" size={18} className="mt-1 shrink-0 text-muted group-hover:text-primary" />
      </a>
    </li>
  );
}
