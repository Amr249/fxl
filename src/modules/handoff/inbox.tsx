import { fmtDate } from '@/lib/format';
import { getDict } from '@/lib/i18n';
import { QueueList } from '@/modules/staff/ui';
import { Badge, Card } from '@/ui';
import { handoffDict } from './i18n';
import { handoffRepo } from './repo';

/** Compact list for the operations dashboard: open orders handed to this employee or to operations with nobody named. */
export async function HandoffInbox({ locale, staffId, includeQueue, limit = 8 }: { locale: string; staffId: string; includeQueue: boolean; limit?: number }) {
  const d = handoffDict(locale);
  const types = getDict(locale).orders.tabs as Record<string, string>;
  const [rows, n] = await Promise.all([handoffRepo.forOps(staffId, limit, includeQueue), handoffRepo.countForOps(staffId, includeQueue)]);
  if (!includeQueue && !n) return null;
  return (
    <Card label={d.label} title={`${d.inbox} (${n})`}>
      <QueueList icon="package" empty={d.inboxEmpty} items={rows.map((r) => ({
        key: r.id, href: `/${locale}/staff/orders/${r.id}`,
        title: <><bdi dir="ltr">{r.orderNo}</bdi> · {r.customer}</>,
        meta: [types[r.type] ?? r.type, fmtDate(r.at, locale, true), r.note].filter(Boolean).join(' · '),
        side: <Badge tone={r.assignedStaffId ? 'primary' : 'muted'}>{d.depts[r.dept ?? ''] ?? r.dept}</Badge>,
      }))} />
    </Card>
  );
}
