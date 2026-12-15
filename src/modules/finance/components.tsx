import Link from '@/ui/link';
import { fmtDate } from '@/lib/format';
import { Badge, EmptyState, Money, Table, type BadgeTone } from '@/ui';
import type { ModDict } from './i18n';
import type { EntryRow } from './repo';

/** Whole dollars with separators, for the big figures of a stat block (the label says the currency). */
export const usd0 = (n: number) => Math.round(n).toLocaleString('en-US');
export const pct = (n: number | null) => (n === null ? '—' : `${n.toLocaleString('en-US', { maximumFractionDigits: 1 })}%`);

const ENTRY_TONE: Record<string, BadgeTone> = { pending: 'warning', approved: 'primary', rejected: 'accent' };
const TRANSFER_TONE: Record<string, BadgeTone> = { sent: 'deep', matched: 'success', mismatch: 'accent' };

export const EntryStatus = ({ status, t }: { status: string; t: ModDict }) => <Badge tone={ENTRY_TONE[status] ?? 'muted'}>{t.status[status] ?? status}</Badge>;
export const TransferStatus = ({ status, t }: { status: string; t: ModDict }) => <Badge tone={TRANSFER_TONE[status] ?? 'muted'}>{t.transferStatus[status] ?? status}</Badge>;

/** Negative dollars in the error colour, the rest in ink. */
export function Usd({ amount, signed }: { amount: number; signed?: boolean }) {
  return <Money amount={amount} currency="USD" className={signed && amount < 0 ? 'text-accent-text' : 'text-ink'} />;
}

export function EntriesTable({ rows, t, locale }: { rows: EntryRow[]; t: ModDict; locale: string }) {
  if (!rows.length) return <EmptyState icon="document" title={t.entries.empty} />;
  const e = t.entries;
  return (
    <Table head={[e.colNo, e.colDay, e.colCategory, e.colDescription, e.colAmount, e.colUsd, e.colStatus]}>
      {rows.map((r) => (
        <tr key={r.id}>
          <td className="whitespace-nowrap">
            <Link href={`/${locale}/staff/finance/entries/${r.id}`} className="text-ink hover:text-primary"><bdi dir="ltr">{r.entryNo}</bdi></Link>
            <span className="block text-xs text-muted">{t.kind[r.kind] ?? r.kind}</span>
          </td>
          <td className="whitespace-nowrap text-body">{fmtDate(r.day, locale)}</td>
          <td className="text-body">
            {(locale === 'en' ? r.categoryEn : r.categoryAr) ?? '—'}
            {r.costType && <span className="block text-xs text-muted">{t.costType[r.costType] ?? r.costType}{r.containerNo ? <> · <bdi dir="ltr">{r.containerNo}</bdi></> : null}{r.orderNo ? <> · <bdi dir="ltr">{r.orderNo}</bdi></> : null}</span>}
          </td>
          <td className="max-w-72 text-body"><span className="line-clamp-2">{r.description}</span>{r.party && <span className="block text-xs text-muted">{r.party}</span>}</td>
          <td><Money amount={r.amount} currency={r.currency} className="text-body" /></td>
          <td><Money amount={r.kind === 'expense' ? -Number(r.amountUsd) : r.amountUsd} currency="USD" className={r.kind === 'expense' ? 'text-accent-text' : 'text-ink'} /></td>
          <td><EntryStatus status={r.status} t={t} /></td>
        </tr>
      ))}
    </Table>
  );
}
