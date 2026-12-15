import { Card, Money, TextLink } from '@/ui';
import { perfDict, type PerfDict } from './i18n';
import { errorRate, onTimeRate, OPS_COUNTS, todayOpsKpis, type OpsKpi } from './ops';
import { KPI_COUNTS, todayKpis, type Kpi, type Sums } from './service';

/** Amounts of several currencies, one per line; a dash when there is none. */
export function SumList({ sums, className }: { sums: Sums; className?: string }) {
  const list = Object.entries(sums).sort(([a], [b]) => a.localeCompare(b));
  if (!list.length) return <span className="text-muted">—</span>;
  return <span className="flex flex-col gap-0.5">{list.map(([c, n]) => <Money key={c} amount={n} currency={c} className={className} />)}</span>;
}

/** The seven figures as tiles. */
export function KpiTiles({ d, kpi, compact }: { d: PerfDict; kpi: Kpi; compact?: boolean }) {
  const tile = 'flex flex-col justify-between gap-3 rounded-xs bg-bg ' + (compact ? 'p-3' : 'min-h-[112px] p-4');
  const num = 'leading-none text-ink tabular-nums ' + (compact ? 'text-2xl' : 'text-[34px]');
  return (
    <div className={'grid grid-cols-2 gap-[5px] sm:grid-cols-4 ' + (compact ? 'xl:grid-cols-7' : '')}>
      {KPI_COUNTS.map((f) => (
        <div key={f} className={tile}>
          <p className="text-xs text-body">{d.kpi[f]}</p>
          <p className={num}>{kpi[f]}</p>
        </div>
      ))}
      <div className={tile + (compact ? ' col-span-2 sm:col-span-2 xl:col-span-1' : ' col-span-2')}>
        <p className="text-xs text-body">{d.kpi.sales}</p>
        <SumList sums={kpi.sales} className={compact ? 'text-sm text-ink' : 'text-xl text-ink'} />
      </div>
    </div>
  );
}

/** Dashboard row for a sales employee: today's seven figures. */
export async function KpiStrip({ locale, staffId }: { locale: string; staffId: string }) {
  const d = perfDict(locale);
  const kpi = await todayKpis(staffId);
  return (
    <Card title={d.today} action={<TextLink href={`/${locale}/staff/performance`}>{d.details}</TextLink>}>
      <KpiTiles d={d} kpi={kpi} compact />
    </Card>
  );
}

/** "4%" with the count it comes from ("1 / 25"); a dash when there is nothing to measure. */
export function Rate({ value, part, of }: { value: number | null; part: number; of: number }) {
  if (value === null) return <span className="text-muted">—</span>;
  return <bdi dir="ltr" className="tabular-nums">{value}% <span className="text-xs text-muted">{part} / {of}</span></bdi>;
}

/** The five operations indicators as tiles. */
export function OpsTiles({ d, kpi, compact }: { d: PerfDict; kpi: OpsKpi; compact?: boolean }) {
  const tile = 'flex flex-col justify-between gap-3 rounded-xs bg-bg ' + (compact ? 'p-3' : 'min-h-[112px] p-4');
  const num = 'leading-none text-ink ' + (compact ? 'text-2xl' : 'text-[34px]');
  return (
    <div className="grid grid-cols-2 gap-[5px] sm:grid-cols-3 xl:grid-cols-5">
      {OPS_COUNTS.map((f) => (
        <div key={f} className={tile}>
          <p className="text-xs text-body">{d.ops.kpi[f]}</p>
          <p className={num + ' tabular-nums'}>{kpi[f]}</p>
        </div>
      ))}
      <div className={tile}>
        <p className="text-xs text-body">{d.ops.kpi.errors}</p>
        <p className={num}><Rate value={errorRate(kpi)} part={kpi.corrected} of={kpi.received} /></p>
      </div>
      <div className={tile}>
        <p className="text-xs text-body">{d.ops.kpi.onTime}</p>
        <p className={num}><Rate value={onTimeRate(kpi)} part={kpi.onTime} of={kpi.containers} /></p>
      </div>
    </div>
  );
}

/** Dashboard row for an operations employee: today's indicators. */
export async function OpsStrip({ locale, staffId }: { locale: string; staffId: string }) {
  const d = perfDict(locale);
  const kpi = await todayOpsKpis(staffId);
  return (
    <Card title={d.ops.today} action={<TextLink href={`/${locale}/staff/performance`}>{d.details}</TextLink>}>
      <OpsTiles d={d} kpi={kpi} compact />
    </Card>
  );
}
