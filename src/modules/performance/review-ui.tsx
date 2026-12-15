import { Money } from '@/ui';
import type { PerfDict } from './i18n';
import { lowerIsBetter, metricUnit, metricValue, type Metrics } from './review';

const dash = <span className="text-muted">—</span>;

/** "Sales value USD", "Tasks completed", … */
export function metricLabel(d: PerfDict, key: string) {
  const [base, currency] = key.split(':');
  const labels: Record<string, string> = {
    ...d.kpi, commission: d.commission,
    received: d.ops.kpi.received, prepared: d.ops.kpi.prepared, consolidated: d.ops.kpi.consolidated, errorRate: d.ops.kpi.errors, prepOnTime: d.ops.kpi.onTime,
    tasksDone: d.emp.tasksDone, tasksOnTime: d.emp.tasksOnTime,
  };
  return currency ? <>{labels[base]} <bdi dir="ltr" className="text-xs text-muted">{currency}</bdi></> : labels[base] ?? key;
}

/** One figure: a count, a percentage or an amount; a dash when there is nothing to measure. */
export function MetricValue({ m, k }: { m: Metrics; k: string }) {
  const v = metricValue(m, k);
  if (v === null) return dash;
  const unit = metricUnit(k);
  if (unit === 'money') return <Money amount={v} currency={k.split(':')[1]} />;
  return <bdi dir="ltr" className="tabular-nums">{v}{unit === 'pct' ? '%' : ''}</bdi>;
}

/** Change against the previous month: ↑/↓ and %, or points for a rate. Green when it is the good direction. */
export function Delta({ d, k, cur, prev }: { d: PerfDict; k: string; cur: Metrics; prev: Metrics }) {
  const [a, b] = [metricValue(cur, k), metricValue(prev, k)];
  if (a === null || b === null) return dash;
  const diff = a - b;
  if (!diff) return <bdi dir="ltr" className="text-muted">0{metricUnit(k) === 'pct' ? '' : '%'}</bdi>;
  const good = diff > 0 !== lowerIsBetter(k);
  // a rate moves by points; a count that started from zero has no percentage
  const size = metricUnit(k) === 'pct' ? `${Math.abs(Math.round(diff))} ${d.emp.points}` : b ? `${Math.abs(Math.round((diff / b) * 100))}%` : '';
  return <span className={'whitespace-nowrap tabular-nums ' + (good ? 'text-success' : 'text-accent-text')}>{diff > 0 ? '↑' : '↓'} {size}</span>;
}
