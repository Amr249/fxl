import Link from 'next/link';
import { fill } from '@/lib/i18n';
import { fmtDate } from '@/lib/format';
import { EmptyState, Icon, StatusBadge, Table, cx } from '@/ui';
import { FileList } from '@/ui/upload';
import type { SupportDict } from './i18n';

type Label = Record<string, string>;
export const statusLabel = (t: SupportDict, s: string) => (t.status as Label)[s] ?? s;
export const categoryLabel = (t: SupportDict, c: string) => (t.category as Label)[c] ?? c;

export function TicketStatus({ t, status }: { t: SupportDict; status: string }) {
  return <StatusBadge status={status} label={statusLabel(t, status)} />;
}

/** "3h", "2d" since a date (staff queue waiting time). */
export function waitedFor(t: SupportDict, since: Date) {
  const m = Math.max(1, Math.round((Date.now() - new Date(since).getTime()) / 60_000));
  if (m < 60) return fill(t.staff.minutes, { n: m });
  if (m < 48 * 60) return fill(t.staff.hours, { n: Math.round(m / 60) });
  return fill(t.staff.days, { n: Math.round(m / 1440) });
}

type Row = { id: string; ticketNo: string; subject: string; category: string; status: string; lastMessageAt: Date; orderNo: string | null };

/** Customer ticket list: table on desktop, cards on phones. */
export function TicketList({ rows, t, locale, empty }: { rows: Row[]; t: SupportDict; locale: string; empty: React.ReactNode }) {
  if (!rows.length) return <>{empty}</>;
  const href = (id: string) => `/${locale}/support/${id}`;
  return (
    <>
      <div className="hidden md:block">
        <Table head={[t.col.ticket, t.col.subject, t.col.category, t.col.order, t.col.status, t.col.updated]}>
          {rows.map((r) => (
            <tr key={r.id} className={cx(r.status === 'answered' && 'bg-tint/40')}>
              <td><Link href={href(r.id)} className="text-primary hover:text-accent-text"><bdi dir="ltr">{r.ticketNo}</bdi></Link></td>
              <td className="max-w-80"><Link href={href(r.id)} className="block truncate text-ink hover:text-primary">{r.subject}</Link></td>
              <td className="text-body">{categoryLabel(t, r.category)}</td>
              <td className="text-body">{r.orderNo ? <bdi dir="ltr">{r.orderNo}</bdi> : '—'}</td>
              <td><TicketStatus t={t} status={r.status} /></td>
              <td className="whitespace-nowrap text-muted">{fmtDate(r.lastMessageAt, locale, true)}</td>
            </tr>
          ))}
        </Table>
      </div>
      <ul className="flex flex-col gap-2 md:hidden">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={href(r.id)} className={cx('flex flex-col gap-2 rounded-xs p-4 transition-colors hover:bg-tint', r.status === 'answered' ? 'bg-tint/60' : 'bg-bg')}>
              <span className="flex items-center justify-between gap-3">
                <bdi dir="ltr" className="text-sm text-primary">{r.ticketNo}</bdi>
                <TicketStatus t={t} status={r.status} />
              </span>
              <span className="text-[15px] text-ink">{r.subject}</span>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                <span>{categoryLabel(t, r.category)}</span>
                {r.orderNo && <bdi dir="ltr">{r.orderNo}</bdi>}
                <span>{fmtDate(r.lastMessageAt, locale, true)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export type ThreadMessage = {
  id: number; author: string; authorId: string | null; body: string; createdAt: Date; staffName: string | null;
  file: { id: string; name: string; size: number; mime: string } | null;
};

/** Consecutive rows of one reply (same author, same timestamp) become one bubble with all its attachments. */
function group(messages: ThreadMessage[]) {
  const out: { key: string; author: string; staffName: string | null; at: Date; bodies: string[]; files: NonNullable<ThreadMessage['file']>[] }[] = [];
  for (const m of messages) {
    const key = `${m.author}|${m.authorId ?? ''}|${new Date(m.createdAt).getTime()}`;
    let g = out.at(-1);
    if (!g || g.key !== key) { g = { key, author: m.author, staffName: m.staffName, at: m.createdAt, bodies: [], files: [] }; out.push(g); }
    if (m.body.trim()) g.bodies.push(m.body);
    if (m.file) g.files.push(m.file);
  }
  return out;
}

/** Chat thread. `viewer` decides which side is "mine": the customer in the portal, FXL in the staff console. */
export function TicketThread({ messages, t, locale, viewer, customerName }: { messages: ThreadMessage[]; t: SupportDict; locale: string; viewer: 'customer' | 'staff'; customerName?: string }) {
  const groups = group(messages);
  if (!groups.length) return <EmptyState icon="chat" title={t.empty} />;
  return (
    <ol className="flex flex-col gap-5">
      {groups.map((g) => {
        const mine = g.author === viewer;
        const fxl = g.author === 'staff';
        const who = fxl
          ? (viewer === 'staff' ? (g.staffName ?? t.fxlTeam) : g.staffName ? `${t.fxlTeam} · ${g.staffName.split(/\s+/)[0]}` : t.fxlTeam)
          : (viewer === 'customer' ? t.you : (customerName ?? t.customerSide));
        return (
          <li key={g.key} className={cx('flex items-end gap-3', mine ? 'flex-row-reverse' : 'flex-row')}>
            <span className={cx('grid size-9 shrink-0 place-items-center rounded-xs text-xs', fxl ? 'bg-primary text-white' : 'bg-tint text-primary')}>
              <Icon name={fxl ? 'chat' : 'user'} size={18} />
            </span>
            <div className={cx('flex max-w-[88%] min-w-0 flex-col gap-1.5 sm:max-w-[75%]', mine ? 'items-end' : 'items-start')}>
              <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <span className="text-ink">{who}</span>
                <span>{fmtDate(g.at, locale, true)}</span>
              </p>
              <div className={cx('flex w-full flex-col gap-3 rounded-xs p-4', mine ? 'bg-tint' : 'bg-bg')}>
                {g.bodies.map((b, i) => <p key={i} className="text-[15px] leading-relaxed break-words whitespace-pre-line text-ink">{b}</p>)}
                {!!g.files.length && <div className="[&_li]:bg-white"><FileList files={g.files} locale={locale} /></div>}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
