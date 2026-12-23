import Link from '@/ui/link';
import { fmtDate } from '@/lib/format';
import { fill } from '@/lib/i18n';
import { Badge, type BadgeTone } from '@/ui';
import { dict } from './i18n';
import { waybillDict } from './waybill-i18n';
import { opsDict } from './ops-i18n';
import { PHOTO_KINDS } from './schema';
import { cbmState, type Photo, type ReceiptRow } from './repo';

export const RECEIPT_TONE: Record<string, BadgeTone> = { in_stock: 'primary', reserved: 'warning', shipped: 'success' };
const CONDITION_TONE: Record<string, BadgeTone> = { ok: 'muted', damaged: 'accent', short: 'accent' };

export const n3 = (v: string | number | null | undefined) => (v == null || v === '' ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 3 }));

export function ReceiptStatus({ status, locale }: { status: string; locale: string }) {
  return <Badge tone={RECEIPT_TONE[status] ?? 'muted'}>{dict(locale).status[status] ?? status}</Badge>;
}

/** Staff only: match with the order, permits, and the order's volume received against its packing list. Nothing for what is not set. */
export function CheckBadges({ r, expected, received, locale }: { r: Pick<ReceiptRow, 'goodsMatch' | 'permits'>; expected: number | null; received: number | null; locale: string }) {
  const c = dict(locale).check;
  const state = expected != null && received != null ? cbmState(received, expected) : null;
  return (
    <>
      {r.goodsMatch && <Badge tone={r.goodsMatch === 'match' ? 'success' : 'accent'}>{c.match[r.goodsMatch] ?? r.goodsMatch}</Badge>}
      {r.permits === 'needed' && <Badge tone="warning">{c.permits.needed}</Badge>}
      {state && <Badge tone={state === 'full' ? 'success' : 'warning'}>{c.cbm[state]} · {fill(c.cbmOf, { n: n3(received), t: n3(expected) })}</Badge>}
    </>
  );
}

/** Thumbnails of the receipt photos (private files behind the session-checked files route). */
export function PhotoStrip({ photos }: { photos: Photo[] }) {
  if (!photos.length) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {photos.map((p) => (
        <li key={p.id}>
          <a href={`/api/files/${p.id}`} target="_blank" rel="noopener" className="block size-16 overflow-hidden rounded-xs bg-white" title={p.name}>
            {p.mime.startsWith('image/')
              // eslint-disable-next-line @next/next/no-img-element -- private file, served by /api/files after the session check
              ? <img src={`/api/files/${p.id}`} alt={p.name} className="size-full object-cover" loading="lazy" />
              : <span className="grid size-full place-items-center px-1 text-center text-[10px] text-primary"><bdi>{p.name.slice(-12)}</bdi></span>}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Receipt photos grouped by stage (on arrival / before packing / after packing). One plain strip when all are arrival photos. */
export function PhotoGroups({ photos, locale }: { photos: Photo[]; locale: string }) {
  if (photos.every((p) => p.kind === 'received')) return <PhotoStrip photos={photos} />;
  const labels = opsDict(locale).photoKinds;
  return (
    <div className="flex flex-col gap-3">
      {PHOTO_KINDS.map((k) => {
        const list = photos.filter((p) => p.kind === k);
        return list.length ? <div key={k} className="flex flex-col gap-1.5"><span className="text-xs text-muted">{labels[k]}</span><PhotoStrip photos={list} /></div> : null;
      })}
    </div>
  );
}

/** One receipt as a block: number, status, supplier, size, condition, photos. */
export function ReceiptCard({ r, photos, locale, orderNo, orderHref }: { r: ReceiptRow; photos: Photo[]; locale: string; orderNo?: string | null; orderHref?: string }) {
  const t = dict(locale);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[15px] text-ink"><bdi dir="ltr">{r.receiptNo}</bdi></span>
          <ReceiptStatus status={r.status} locale={locale} />
          {r.condition !== 'ok' && <Badge tone={CONDITION_TONE[r.condition] ?? 'muted'}>{t.condition[r.condition] ?? r.condition}</Badge>}
        </div>
        <span className="text-xs text-muted">{t.receivedAt}: {fmtDate(r.receivedAt, locale)}</span>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
        <div><dt className="text-xs text-muted">{t.supplier}</dt><dd className="text-ink">{r.supplierName ? <bdi>{r.supplierName}</bdi> : '—'}</dd></div>
        <div><dt className="text-xs text-muted">{t.totals.cartons}</dt><dd className="tabular-nums text-ink" dir="ltr">{r.cartons.toLocaleString('en-US')}</dd></div>
        <div><dt className="text-xs text-muted">{t.totals.kg}</dt><dd className="tabular-nums text-ink" dir="ltr">{n3(r.weightKg)}</dd></div>
        <div><dt className="text-xs text-muted">{t.totals.cbm}</dt><dd className="tabular-nums text-ink" dir="ltr">{n3(r.cbm)}</dd></div>
      </dl>
      {r.description && <p className="text-sm leading-relaxed text-body">{r.description}</p>}
      {r.courierTrackingNo && <p className="text-xs text-muted">{t.tracking}: <bdi dir="ltr">{r.courierTrackingNo}</bdi></p>}
      {r.notes && <p className="text-xs leading-relaxed text-muted">{t.notes}: {r.notes}</p>}
      <PhotoGroups photos={photos} locale={locale} />
      {r.waybillAt && <p className="text-sm"><Link href={`/${locale}/warehouse/${r.id}/waybill`} className="text-primary hover:text-accent-text">{waybillDict(locale).open}</Link></p>}
      {orderNo && (
        <p className="text-sm text-body">{t.order}: {orderHref ? <Link href={orderHref} className="text-primary hover:text-accent-text"><bdi dir="ltr">{orderNo}</bdi></Link> : <bdi dir="ltr">{orderNo}</bdi>}</p>
      )}
    </div>
  );
}

/** Totals of a set of receipts (cartons, kg, CBM). */
export function receiptTotals(rows: Pick<ReceiptRow, 'cartons' | 'weightKg' | 'cbm'>[]) {
  return rows.reduce((a, r) => ({ cartons: a.cartons + r.cartons, kg: a.kg + Number(r.weightKg ?? 0), cbm: a.cbm + Number(r.cbm ?? 0) }), { cartons: 0, kg: 0, cbm: 0 });
}

export const receiptsSummary = (locale: string, rows: Pick<ReceiptRow, 'cartons'>[]) =>
  fill(dict(locale).onRequest.total, { n: rows.length, c: rows.reduce((a, r) => a + r.cartons, 0) });
