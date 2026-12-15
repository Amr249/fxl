import Link from '@/ui/link';
import type { ReactNode } from 'react';
import { fmtDate } from '@/lib/format';
import { ksaNoon } from '@/modules/crm/dates';
import { StageBadge } from '@/modules/shipments/components';
import { QueueList } from '@/modules/staff/ui';
import { Badge, Card, cx, TextLink } from '@/ui';
import { containersDict, type ContainersDict } from './i18n';
import { containersRepo, containerToday, type LoadRow } from './repo';
import { capacityOf, isLate, shares, spaceLeft } from './rules';
import { fill } from '@/lib/i18n';

/** A date column value ("YYYY-MM-DD", a Saudi calendar day) for display. */
export const fmtDay = (day: string | null, locale: string) => (day ? fmtDate(ksaNoon(day), locale) : '—');
const n = (v: number | null, digits: number) => (v == null ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: digits }));

/** Stage badge, plus the danger "late" badge when the preparation deadline has passed and the container has not left. */
export function ContainerBadges({ d, locale, c }: { d: ContainersDict; locale: string; c: { status: string; prepDeadlineOn: string | null } }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <StageBadge stage={c.status} locale={locale} />
      {isLate(c, containerToday()) && <Badge tone="accent">{d.late}</Badge>}
    </span>
  );
}

/** Totals of a loading list: cartons, weight, volume, and how full the container is. */
export function loadTotals(rows: LoadRow[], type: string) {
  const sum = (k: 'cartons' | 'weightKg' | 'cbm') => (rows.some((r) => r[k] != null) ? rows.reduce((a, r) => a + (r[k] ?? 0), 0) : null);
  const cbm = sum('cbm');
  const capacity = capacityOf(type);
  return { cartons: sum('cartons'), weightKg: sum('weightKg'), cbm, capacity, fill: cbm != null && capacity > 0 ? Math.round((cbm / capacity) * 1000) / 10 : null };
}

/** Room left in a container with a small bar of what is loaded. `unmeasured` = shipments without a volume, so the real room is less. */
export function SpaceLeft({ d, type, loadedCbm, unmeasured }: { d: ContainersDict; type: string; loadedCbm: number; unmeasured: number }) {
  const left = spaceLeft(type, loadedCbm);
  const capacity = capacityOf(type);
  const pct = capacity > 0 ? Math.min(100, (loadedCbm / capacity) * 100) : 0;
  return (
    <span className="flex min-w-32 flex-col gap-1.5">
      <span className={cx('whitespace-nowrap text-sm', left < 0 ? 'text-accent-text' : 'text-ink')}>
        {left > 0 ? <><bdi dir="ltr">{n(left, 2)}</bdi> {d.of} <bdi dir="ltr">{capacity}</bdi> {d.cbm}</> : left < 0 ? <>{d.over} · <bdi dir="ltr">{n(-left, 2)}</bdi> {d.cbm}</> : d.full}
      </span>
      <span className="block h-1.5 overflow-hidden rounded-xs bg-line"><span className={cx('block h-full', left < 0 ? 'bg-accent' : 'bg-primary')} style={{ width: `${pct}%` }} /></span>
      {unmeasured > 0 && <span className="text-xs text-accent-text">{fill(d.unmeasured, { n: unmeasured })}</span>}
    </span>
  );
}

/** Fill percentage with a simple bar; over 100% turns to the danger colour. */
export function FillBar({ d, totals }: { d: ContainersDict; totals: ReturnType<typeof loadTotals> }) {
  const pct = totals.fill ?? 0;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span className="text-muted">{d.fill}</span>
        <span className="text-ink"><bdi dir="ltr">{n(totals.fill, 1)}%</bdi> · <bdi dir="ltr">{n(totals.cbm, 3)}</bdi> {d.of} <bdi dir="ltr">{totals.capacity}</bdi> {d.cbm}</span>
      </div>
      <div className="h-3 overflow-hidden rounded-xs bg-bg print:border print:border-black" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, pct)}>
        <div className={cx('h-full print:bg-black', pct > 100 ? 'bg-accent-text' : 'bg-primary')} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
    </div>
  );
}

/**
 * The loading list: customer, tracking, cartons, weight, volume and each row's share of the total volume
 * (the basis for splitting the container cost). `action` adds a last column (the remove button on the staff page).
 * `slice` shows one page of the rows (totals, shares and the fill bar still cover the whole list); `footer` goes under the table (the pager).
 * No money here. Cards on phones unless `plain` (the printable version is always a table).
 */
/** `show` = the rows to list (a searched / paged part of `rows`); the totals and the volume shares always cover all of `rows`. */
export function LoadingList({ d, locale, rows: all, type, action, plain, slice, show, footer }: {
  d: ContainersDict; locale: string; rows: LoadRow[]; type: string; action?: (r: LoadRow) => ReactNode; plain?: boolean; slice?: { start: number; size: number }; show?: LoadRow[]; footer?: ReactNode;
}) {
  const totals = loadTotals(all, type);
  const share = shares(all.map((r) => r.cbm));
  const first = slice?.start ?? 0;
  const rows = show ?? (slice ? all.slice(first, first + slice.size) : all);
  const at = show ? new Map(all.map((r, i) => [r.id, i])) : null;
  const pct = (i: number) => { const x = share[at ? at.get(rows[i].id) ?? -1 : first + i]; return x == null ? '—' : `${n(x, 1)}%`; };
  const tracking = (r: LoadRow) => (
    <span className="flex flex-col gap-0.5">
      {plain ? <bdi dir="ltr">{r.trackingNo}</bdi> : <Link href={`/${locale}/staff/shipments/${r.id}`} className="text-primary hover:text-accent-text"><bdi dir="ltr">{r.trackingNo}</bdi></Link>}
      {r.containerTracking && <bdi dir="ltr" className="text-xs text-muted">{r.containerTracking}</bdi>}
    </span>
  );
  const head = [d.customer, d.tracking, d.cartons, `${d.weight} (${d.kg})`, `${d.volume} (${d.cbm})`, d.share, ...(action ? [''] : [])];
  const cell = plain ? 'border border-black px-2 py-1.5' : 'px-4 py-3.5';
  return (
    <div className="flex flex-col gap-5">
      {!plain && (
        <ul className="flex flex-col md:hidden">
          {rows.map((r, i) => (
            <li key={r.id} className="flex flex-col gap-2 border-b border-line py-4 first:pt-0">
              <span className="flex items-start justify-between gap-3"><span className="text-[15px] text-ink">{r.customer}</span>{action?.(r)}</span>
              <span className="text-sm">{tracking(r)}</span>
              <span className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-body">
                <span>{d.cartons}: <bdi dir="ltr">{n(r.cartons, 0)}</bdi></span>
                <span>{d.weight}: <bdi dir="ltr">{n(r.weightKg, 2)}</bdi> {d.kg}</span>
                <span>{d.volume}: <bdi dir="ltr">{n(r.cbm, 3)}</bdi> {d.cbm}</span>
                <span>{d.share}: <bdi dir="ltr">{pct(i)}</bdi></span>
              </span>
            </li>
          ))}
          <li className="flex flex-wrap gap-x-4 gap-y-1 pt-4 text-sm text-ink">
            <span>{d.total}</span>
            <span>{d.cartons}: <bdi dir="ltr">{n(totals.cartons, 0)}</bdi></span>
            <span>{d.weight}: <bdi dir="ltr">{n(totals.weightKg, 2)}</bdi> {d.kg}</span>
            <span>{d.volume}: <bdi dir="ltr">{n(totals.cbm, 3)}</bdi> {d.cbm}</span>
          </li>
        </ul>
      )}
      <div className={cx('overflow-x-auto', !plain && 'hidden md:block')}>
        <table className={cx('w-full text-start text-sm', plain && 'border-collapse')}>
          <thead>
            <tr className={cx('text-xs', plain ? 'text-black' : 'border-b border-line text-muted')}>
              {head.map((h, i) => <th key={i} className={cx(cell, 'whitespace-nowrap text-start font-normal', plain && 'font-bold')}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} className={plain ? undefined : 'border-b border-line'}>
                <td className={cell}>{r.customer}<span className="block text-xs text-muted print:text-black"><bdi dir="ltr">{r.accountCode}</bdi></span></td>
                <td className={cell}>{tracking(r)}</td>
                <td className={cell}><bdi dir="ltr">{n(r.cartons, 0)}</bdi></td>
                <td className={cell}><bdi dir="ltr">{n(r.weightKg, 2)}</bdi></td>
                <td className={cell}><bdi dir="ltr">{n(r.cbm, 3)}</bdi></td>
                <td className={cell}><bdi dir="ltr">{pct(i)}</bdi></td>
                {action && <td className={cell}><span className="flex justify-end">{action(r)}</span></td>}
              </tr>
            ))}
            <tr className="text-ink">
              <td className={cx(cell, 'font-bold')} colSpan={2}>{d.total}</td>
              <td className={cx(cell, 'font-bold')}><bdi dir="ltr">{n(totals.cartons, 0)}</bdi></td>
              <td className={cx(cell, 'font-bold')}><bdi dir="ltr">{n(totals.weightKg, 2)}</bdi></td>
              <td className={cx(cell, 'font-bold')}><bdi dir="ltr">{n(totals.cbm, 3)}</bdi></td>
              <td className={cx(cell, 'font-bold')}>{totals.cbm ? <bdi dir="ltr">100%</bdi> : '—'}</td>
              {action && <td className={cell} />}
            </tr>
          </tbody>
        </table>
      </div>
      {footer}
      <FillBar d={d} totals={totals} />
    </div>
  );
}

/** Dashboard card for operations and management: the containers that can still take goods, with the room left in each. */
export async function ContainerSpaceCard({ locale, limit = 5 }: { locale: string; limit?: number }) {
  const d = containersDict(locale);
  const rows = await containersRepo.withSpace(limit);
  const base = `/${locale}/staff/containers`;
  return (
    <Card title={d.spaceTitle} action={<TextLink href={`${base}?status=space`}>{d.viewAll}</TextLink>}>
      <QueueList icon="container" empty={d.noSpace} items={rows.map((c) => ({
        key: c.id, href: `${base}/${c.id}`,
        title: <bdi dir="ltr">{c.number}</bdi>,
        meta: [d.types[c.type] ?? c.type, c.prepDeadlineOn ? `${d.prepDeadline}: ${fmtDay(c.prepDeadlineOn, locale)}` : null].filter(Boolean).join(' · '),
        side: <SpaceLeft d={d} type={c.type} loadedCbm={c.loadedCbm} unmeasured={c.unmeasured} />,
      }))} />
    </Card>
  );
}

/** Dashboard card for operations and management: containers past their preparation deadline that have not left. */
export async function LateContainersCard({ locale, limit = 5 }: { locale: string; limit?: number }) {
  const d = containersDict(locale);
  const rows = await containersRepo.late(limit);
  const base = `/${locale}/staff/containers`;
  return (
    <Card title={d.lateTitle} action={<TextLink href={`${base}?status=late`}>{d.viewAll}</TextLink>}>
      <QueueList icon="container" empty={d.noLate} items={rows.map((c) => ({
        key: c.id, href: `${base}/${c.id}`,
        title: <bdi dir="ltr">{c.number}</bdi>,
        meta: [c.carrier, `${d.prepDeadline}: ${fmtDay(c.prepDeadlineOn, locale)}`].filter(Boolean).join(' · '),
        side: <Badge tone="accent">{d.late}</Badge>,
      }))} />
    </Card>
  );
}
