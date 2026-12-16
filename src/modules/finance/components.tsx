import Link from '@/ui/link';
import { fmtDate } from '@/lib/format';
import { Badge, EmptyState, Money, Table, type BadgeTone } from '@/ui';
import type { ModDict } from './i18n';
import type { EntryRow } from './repo';
import { Bulk, RowActions, RowCheck, SelectAll, type BulkAction } from '@/ui/table-kit';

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

/** `bulk`: the bulk bar's actions; `del`: the row delete icon (entries not yet approved). */
export function EntriesTable({ rows, t, locale, bulk, del }: { rows: EntryRow[]; t: ModDict; locale: string; bulk?: BulkAction[]; del?: { action: BulkAction['action']; confirm: string } }) {
  if (!rows.length) return <EmptyState icon="document" title={t.entries.empty} />;
  const e = t.entries;
  return (
    <Bulk ids={bulk ? rows.map((r) => r.id) : []} locale={locale} actions={bulk ?? []}>
    <Table head={[...(bulk ? [<SelectAll key="all" />] : []), e.colNo, e.colDay, e.colCategory, e.colDescription, e.colAmount, e.colUsd, e.colStatus, '']}>
      {rows.map((r) => (
        <tr key={r.id}>
          {bulk && <td className="w-10"><RowCheck id={r.id} label={r.entryNo} /></td>}
          <td className="whitespace-nowrap">
            <Link href={`/${locale}/staff/finance/entries/${r.id}`} className="text-ink hover:text-primary"><bdi dir="ltr">{r.entryNo}</bdi></Link>
            <span className="block text-xs text-muted">{t.kind[r.kind] ?? r.kind}</span>
          </td>
          <td className="whitespace-nowrap text-body">{fmtDate(r.day, locale)}</td>
          <td className="text-body">
            {(locale !== 'ar' ? r.categoryEn : r.categoryAr) ?? '—'}
            {r.costType && <span className="block text-xs text-muted">{t.costType[r.costType] ?? r.costType}{r.containerNo ? <> · <bdi dir="ltr">{r.containerNo}</bdi></> : null}{r.orderNo ? <> · <bdi dir="ltr">{r.orderNo}</bdi></> : null}</span>}
          </td>
          <td className="max-w-72 text-body"><span className="line-clamp-2">{r.description}</span>{r.party && <span className="block text-xs text-muted">{r.party}</span>}</td>
          <td><Money amount={r.amount} currency={r.currency} className="text-body" /></td>
          <td><Money amount={r.kind === 'expense' ? -Number(r.amountUsd) : r.amountUsd} currency="USD" className={r.kind === 'expense' ? 'text-accent-text' : 'text-ink'} /></td>
          <td><EntryStatus status={r.status} t={t} /></td>
          <td className="w-20"><RowActions locale={locale} view={`/${locale}/staff/finance/entries/${r.id}`}
            del={del && r.status !== 'approved' ? { action: del.action, id: r.id, confirm: del.confirm, extra: { cmd: 'delete' } } : undefined} /></td>
        </tr>
      ))}
    </Table>
    </Bulk>
  );
}
