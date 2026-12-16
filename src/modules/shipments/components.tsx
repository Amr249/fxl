import Link from '@/ui/link';
import { cityName, fmtDate } from '@/lib/format';
import { cx, EmptyState, Icon, InfoGrid, StatusBadge, Timeline } from '@/ui';
import { dict } from './i18n';
import { stageLabels, statusNames } from './statuses';
import { MODE_ICON, STAGE_ICON, STAGE_STEPS, stageIndex } from './stages';
import { Bulk, InlineSelect, RowActions, RowCheck, SelectAll, type BulkAction } from '@/ui/table-kit';

type Row = {
  id: number; trackingNo: string; stage: string; eta: Date | null; mode: string | null; orderMode: string | null; orderId: string; orderNo: string;
  originAr: string | null; originEn: string | null; destAr: string | null; destEn: string | null; customerName?: string | null; accountCode?: string | null;
};

const modeOf = (r: { mode: string | null; orderMode: string | null }) => r.mode ?? (r.orderMode === 'air' ? 'air' : r.orderMode === 'sea' ? 'sea' : null);

export function ModeIcon({ mode, locale }: { mode: string | null; locale: string }) {
  const t = dict(locale);
  if (!mode) return <span className="text-muted">—</span>;
  return (
    <span className="inline-flex items-center gap-2 text-body" title={t.modes[mode as 'sea'] ?? mode}>
      <span className="grid size-8 place-items-center rounded-xs bg-primary text-white"><Icon name={MODE_ICON[mode] ?? 'container'} size={16} /></span>
      <span className="text-sm">{t.modes[mode as 'sea'] ?? mode}</span>
    </span>
  );
}

export function Route({ r, locale }: { r: Pick<Row, 'originAr' | 'originEn' | 'destAr' | 'destEn'>; locale: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-body">
      <span>{cityName({ nameAr: r.originAr, nameEn: r.originEn }, locale)}</span>
      <Icon name="arrow-right" size={14} className="text-muted" />
      <span>{cityName({ nameAr: r.destAr, nameEn: r.destEn }, locale)}</span>
    </span>
  );
}

/** Server component: the name is the one the owner chose (statuses.ts), read once per request. */
export async function StageBadge({ stage, locale }: { stage: string; locale: string }) {
  return <StatusBadge status={stage} label={(await stageLabels(locale))[stage] ?? stage} />;
}

/** Table on wide screens, cards on phones. `base` = '/ar/shipments' or '/ar/staff/shipments'. */
/** `noMatch`: the text to show when the list is empty because of a search or a filter (not "nothing here yet"). */
/** `kit` (staff, operations): checkboxes with a bulk "change stage" bar and a stage select in each row. */
export function ShipmentList({ rows, locale, base, staff, noMatch, kit }: {
  rows: Row[]; locale: string; base: string; staff?: boolean; noMatch?: string;
  kit?: { action: BulkAction['action']; stages: { value: string; label: string }[]; label: string; placeholder: string };
}) {
  const t = dict(locale);
  if (!rows.length && noMatch) return <EmptyState icon="search" title={noMatch} />;
  if (!rows.length) return <EmptyState icon="route" title={staff ? t.staff.empty : t.empty} sub={staff ? undefined : t.emptySub} />;
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <Bulk ids={kit ? rows.map((r) => String(r.id)) : []} locale={locale}
          actions={kit ? [{ key: 'stage', label: kit.label, action: kit.action, field: { name: 'stage', placeholder: kit.placeholder, options: kit.stages } }] : []}>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              {kit && <th className="w-10 px-3 py-3 text-start"><SelectAll /></th>}
              {[t.colTracking, t.colOrder, ...(staff ? [t.staff.colCustomer] : []), t.colMode, t.colRoute, t.colStage, t.colEta, ''].map((h, i) => <th key={i} className="whitespace-nowrap px-3 py-3 text-start font-normal">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-line last:border-0 hover:bg-bg/60">
                {kit && <td className="w-10 px-3 py-3.5"><RowCheck id={String(r.id)} label={r.trackingNo} /></td>}
                <td className="whitespace-nowrap px-3 py-3.5"><Link href={`${base}/${r.id}`} className="text-ink hover:text-primary"><bdi dir="ltr">{r.trackingNo}</bdi></Link></td>
                <td className="whitespace-nowrap px-3 py-3.5 text-body"><bdi dir="ltr">{r.orderNo}</bdi></td>
                {staff && <td className="px-3 py-3.5 text-body">{r.customerName}<span className="block text-xs text-muted"><bdi dir="ltr">{r.accountCode}</bdi></span></td>}
                <td className="px-3 py-3.5"><ModeIcon mode={modeOf(r)} locale={locale} /></td>
                <td className="px-3 py-3.5"><Route r={r} locale={locale} /></td>
                <td className="px-3 py-3.5">{kit
                  ? <InlineSelect action={kit.action} id={String(r.id)} name="stage" value={r.stage} locale={locale} label={t.colStage}
                      options={kit.stages.some((o) => o.value === r.stage) ? kit.stages : [{ value: r.stage, label: r.stage }, ...kit.stages]} tones={{ delivered: 'good' }} />
                  : <StageBadge stage={r.stage} locale={locale} />}</td>
                <td className="whitespace-nowrap px-3 py-3.5 text-body">{r.stage === 'delivered' ? t.delivered : fmtDate(r.eta, locale)}</td>
                <td className="px-3 py-3.5 text-end">{staff
                  ? <RowActions locale={locale} view={`${base}/${r.id}`} />
                  : <Link href={`${base}/${r.id}`} className="text-primary hover:underline">{t.view}</Link>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </Bulk>
      </div>
      <ul className="flex flex-col gap-2 md:hidden">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={`${base}/${r.id}`} className="flex flex-col gap-3 rounded-xs bg-bg p-4">
              <span className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <span className="grid size-8 place-items-center rounded-xs bg-primary text-white"><Icon name={MODE_ICON[modeOf(r) ?? ''] ?? 'container'} size={16} /></span>
                  <bdi dir="ltr" className="text-ink">{r.trackingNo}</bdi>
                </span>
                <StageBadge stage={r.stage} locale={locale} />
              </span>
              <span className="text-sm"><Route r={r} locale={locale} /></span>
              <span className="flex flex-wrap justify-between gap-2 text-xs text-muted">
                <span><bdi dir="ltr">{r.orderNo}</bdi>{staff && r.customerName ? ` · ${r.customerName}` : ''}</span>
                <span>{r.stage === 'delivered' ? t.delivered : `${t.colEta}: ${fmtDate(r.eta, locale)}`}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The numbered stages: done purple, current orange, later muted (all muted while the goods are awaited). Vertical on phones. */
export async function StageStepper({ stage, locale }: { stage: string; locale: string }) {
  const t = dict(locale);
  const names = await stageLabels(locale);
  const cur = stageIndex(stage) - 1; // `awaiting` is before the first step
  const delivered = stage === 'delivered';
  return (
    <ol className="grid grid-cols-1 gap-[5px] rounded-xs bg-white p-[5px] sm:grid-cols-3" aria-label={t.progress}>
      {STAGE_STEPS.map((k, i) => {
        const st = i < cur || (delivered && i === cur) ? 'done' : i === cur ? 'current' : 'next';
        const tone = st === 'done' ? (delivered && i === cur ? 'bg-success text-white' : 'bg-primary text-white') : st === 'current' ? 'bg-accent text-white' : 'bg-bg text-body';
        return (
          <li key={k} aria-current={st === 'current' ? 'step' : undefined} className={cx('flex items-center gap-3 rounded-xs p-3', tone)}>
            <span className="flex items-center gap-2">
              <Icon name={STAGE_ICON[k]} size={18} />
              <span className={cx('text-xs', st === 'next' ? 'text-muted' : 'text-white/75')} dir="ltr">{String(i + 1).padStart(2, '0')}</span>
            </span>
            <span className="text-sm leading-snug">{names[k]}</span>
          </li>
        );
      })}
    </ol>
  );
}

type Ev = { id: number; stage: string; statusId?: number | null; location: string | null; note: string | null; occurredAt: Date; source: string };

/** An event recorded with a custom status shows that status' name (kept even after the status is hidden); staff also see its stage. */
export async function EventsTimeline({ events, locale, staff }: { events: Ev[]; locale: string; staff?: boolean }) {
  const t = dict(locale);
  const [names, custom] = await Promise.all([stageLabels(locale), statusNames(locale)]);
  const own = (e: Ev) => (e.statusId ? custom[e.statusId] : undefined);
  if (!events.length) return <p className="text-sm text-muted">{t.noEvents}</p>;
  return (
    <Timeline items={events.map((e, i) => ({
      title: own(e) ?? names[e.stage] ?? e.stage,
      meta: [fmtDate(e.occurredAt, locale, true), staff && own(e) ? names[e.stage] ?? e.stage : null, e.location, staff ? (t.staff.eventsSource as Record<string, string>)[e.source] : null].filter(Boolean).join(' · '),
      note: e.note ?? undefined,
      current: i === 0,
    }))} />
  );
}

type Shipment = { trackingNo: string; mode: string | null; carrier: string | null; containerNo: string | null; blNo: string | null; cbm: string | null; weightKg: string | null; eta: Date | null; stage: string; containerTracking?: string | null };

export function ShipmentInfo({ sh, route, orderMode, locale, orderLink }: {
  sh: Shipment; route: Pick<Row, 'originAr' | 'originEn' | 'destAr' | 'destEn'>; orderMode: string | null; locale: string; orderLink?: { href: string; no: string };
}) {
  const t = dict(locale);
  const n = (v: string | null, unit: string, d: number) => (v == null ? null : <bdi dir="ltr">{Number(v).toLocaleString('en-US', { maximumFractionDigits: d })} {unit}</bdi>);
  return (
    <InfoGrid cols={2} items={[
      { label: t.trackingNo, value: <bdi dir="ltr">{sh.trackingNo}</bdi> },
      ...(sh.containerTracking ? [{ label: t.containerTracking, value: <bdi dir="ltr">{sh.containerTracking}</bdi> }] : []),
      ...(orderLink ? [{ label: t.order, value: <Link href={orderLink.href} className="text-primary hover:underline"><bdi dir="ltr">{orderLink.no}</bdi></Link> }] : []),
      { label: t.mode, value: <ModeIcon mode={modeOf({ mode: sh.mode, orderMode })} locale={locale} /> },
      { label: t.route, value: <Route r={route} locale={locale} /> },
      { label: t.carrier, value: sh.carrier ? <bdi>{sh.carrier}</bdi> : null },
      { label: t.containerNo, value: sh.containerNo ? <bdi dir="ltr">{sh.containerNo}</bdi> : null },
      { label: t.blNo, value: sh.blNo ? <bdi dir="ltr">{sh.blNo}</bdi> : null },
      { label: t.eta, value: sh.stage === 'delivered' ? t.delivered : sh.eta ? fmtDate(sh.eta, locale) : null },
      { label: t.cbm, value: n(sh.cbm, t.cbmUnit, 3) },
      { label: t.weight, value: n(sh.weightKg, t.kgUnit, 2) },
    ]} />
  );
}
