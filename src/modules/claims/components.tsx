import Link from '@/ui/link';
import { fmtDate } from '@/lib/format';
import { Badge, Icon, Money, Table, Timeline, cx, type BadgeTone } from '@/ui';
import type { ClaimsDict } from './i18n';
import { Bulk, RowActions, RowCheck, SelectAll, type BulkAction } from '@/ui/table-kit';

type Label = Record<string, string>;
export const statusLabel = (t: ClaimsDict, s: string) => (t.status as Label)[s] ?? s;
export const kindLabel = (t: ClaimsDict, k: string) => (t.kind as Label)[k] ?? k;

const TONE: Record<string, BadgeTone> = { submitted: 'warning', under_review: 'primary', approved: 'deep', rejected: 'accent', paid: 'success' };

export function ClaimStatus({ t, status }: { t: ClaimsDict; status: string }) {
  return <Badge tone={TONE[status] ?? 'muted'}>{statusLabel(t, status)}</Badge>;
}

/** The FXL policy, shown on the list, the form and the detail page. */
export function ClaimRules({ t, className }: { t: ClaimsDict; className?: string }) {
  return (
    <div className={cx('flex flex-col gap-3 rounded-xs bg-tint p-5', className)}>
      <p className="flex items-center gap-2 text-[15px] text-primary"><Icon name="info" size={18} />{t.ruleTitle}</p>
      <ul className="flex flex-col gap-2 text-sm leading-relaxed text-body">
        <li className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 bg-accent" /><span>{t.ruleCap}</span></li>
        <li className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 bg-accent" /><span>{t.ruleWait}</span></li>
        <li className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 bg-line" /><span className="text-muted">{t.ruleLiability}</span></li>
      </ul>
    </div>
  );
}

type Row = {
  id: string; claimNo: string; kind: string; status: string; claimedAmount: string | null; decidedAmount: string | null; currency: string;
  createdAt: Date; trackingNo: string | null; orderNo: string | null; customerName?: string; accountCode?: string;
};

const amountOf = (v: string | null, currency: string) => (v ? <Money amount={v} currency={currency} /> : <span className="text-muted">—</span>);

/** Claim list: table on desktop, cards on phones. `base` is the detail path prefix (customer or staff). */
/** `bulk`: the staff list's bulk bar (checkboxes and icon actions come with it). */
export function ClaimList({ rows, t, locale, base, staff, bulk }: { rows: Row[]; t: ClaimsDict; locale: string; base: string; staff?: boolean; bulk?: BulkAction[] }) {
  const href = (id: string) => `${base}/${id}`;
  const head = [...(bulk ? [<SelectAll key="all" />] : []), t.col.claim, ...(staff ? [t.col.customer] : []), t.col.shipment, t.col.kind, t.col.claimed, t.col.decided, t.col.status, t.col.created, ...(bulk ? [''] : [])];
  return (
    <>
      <div className="hidden lg:block">
        <Bulk ids={bulk ? rows.map((r) => r.id) : []} locale={locale} actions={bulk ?? []}>
        <Table head={head}>
          {rows.map((r) => (
            <tr key={r.id} className={cx(staff && r.status === 'submitted' && 'bg-tint/40')}>
              {bulk && <td className="w-10"><RowCheck id={r.id} label={r.claimNo} /></td>}
              <td><Link href={href(r.id)} className="text-primary hover:text-accent-text"><bdi dir="ltr">{r.claimNo}</bdi></Link></td>
              {staff && (
                <td>
                  <span className="block text-ink">{r.customerName}</span>
                  <bdi dir="ltr" className="text-xs text-muted">{r.accountCode}</bdi>
                </td>
              )}
              <td>
                {r.trackingNo ? <bdi dir="ltr" className="block text-ink">{r.trackingNo}</bdi> : '—'}
                {r.orderNo && <bdi dir="ltr" className="text-xs text-muted">{r.orderNo}</bdi>}
              </td>
              <td className="text-body">{kindLabel(t, r.kind)}</td>
              <td>{amountOf(r.claimedAmount, r.currency)}</td>
              <td>{amountOf(r.decidedAmount, r.currency)}</td>
              <td><ClaimStatus t={t} status={r.status} /></td>
              <td className="whitespace-nowrap text-muted">{fmtDate(r.createdAt, locale)}</td>
              {bulk && <td className="w-12"><RowActions locale={locale} view={href(r.id)} /></td>}
            </tr>
          ))}
        </Table>
        </Bulk>
      </div>
      <ul className="flex flex-col gap-2 lg:hidden">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={href(r.id)} className={cx('flex flex-col gap-2 rounded-xs p-4 transition-colors hover:bg-tint', staff && r.status === 'submitted' ? 'bg-tint/60' : 'bg-bg')}>
              <span className="flex items-center justify-between gap-3">
                <bdi dir="ltr" className="text-sm text-primary">{r.claimNo}</bdi>
                <ClaimStatus t={t} status={r.status} />
              </span>
              <span className="text-[15px] text-ink">{kindLabel(t, r.kind)}{r.trackingNo && <> · <bdi dir="ltr">{r.trackingNo}</bdi></>}</span>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                {staff && r.customerName && <span>{r.customerName}</span>}
                {r.orderNo && <bdi dir="ltr">{r.orderNo}</bdi>}
                {r.decidedAmount ? <Money amount={r.decidedAmount} currency={r.currency} /> : r.claimedAmount ? <Money amount={r.claimedAmount} currency={r.currency} /> : null}
                <span>{fmtDate(r.createdAt, locale)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

type HistoryRow = { id: number; actorType: string; action: string; diff: unknown; createdAt: Date; staffName: string | null };

/** Claim history from the audit log: opened, then every status / amount / note change. */
export function ClaimHistory({ rows, t, locale }: { rows: HistoryRow[]; t: ClaimsDict; locale: string }) {
  if (!rows.length) return <p className="text-sm text-muted">—</p>;
  return (
    <Timeline items={rows.map((h, i) => {
      const d = (h.diff && typeof h.diff === 'object' ? h.diff : {}) as Record<string, { from?: unknown; to?: unknown } | undefined>;
      const st = d.status?.to;
      const title = h.action === 'claim.create' ? t.staff.created : typeof st === 'string' ? statusLabel(t, st) : t.staff.changed;
      const amount = d.decidedAmount?.to;
      const note = d.note?.to;
      return {
        title,
        meta: <>{fmtDate(h.createdAt, locale, true)} · {h.actorType === 'staff' ? (h.staffName ?? 'FXL') : t.staff.byCustomer}</>,
        note: (typeof amount === 'string' || typeof note === 'string') ? (
          <span className="flex flex-col gap-1">
            {typeof amount === 'string' && <span className="text-ink"><bdi dir="ltr">{Number(amount).toLocaleString('en-US', { minimumFractionDigits: 2 })}</bdi></span>}
            {typeof note === 'string' && <span className="whitespace-pre-line">{note}</span>}
          </span>
        ) : undefined,
        current: i === rows.length - 1,
      };
    })} />
  );
}
