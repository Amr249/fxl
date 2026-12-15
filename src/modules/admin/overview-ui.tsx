import type { ReactNode } from 'react';
import { getDict } from '@/lib/i18n';
import { aiScoreDict, aiTone } from '@/modules/ai-score/i18n';
import { containersDict } from '@/modules/containers/i18n';
import { crmDict } from '@/modules/crm/i18n';
import { dict as reportsDict } from '@/modules/reports/i18n';
import { currencyNote, money } from '@/modules/reports/sections';
import { QueueList, since } from '@/modules/staff/ui';
import { Badge, Card, SectionLabel, Stat, TextLink } from '@/ui';
import { adminDict } from './i18n';
import { adminOverview } from './overview';

const GRID = { 4: 'xl:grid-cols-4', 5: 'xl:grid-cols-5' };

/** A titled row of Stat tiles (the look of `Frame`, with room for five). */
function Group({ title, action, cols = 4, children }: { title: string; action?: ReactNode; cols?: 4 | 5; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3 px-1"><SectionLabel>{title}</SectionLabel>{action}</div>
      <div className={`grid grid-cols-1 gap-[5px] rounded-xs bg-white p-[5px] sm:grid-cols-2 ${GRID[cols]}`}>{children}</div>
    </section>
  );
}

/** The owner's overview on the staff home page: customers, orders, containers and money at a glance. Admin only. */
export async function AdminOverview({ locale }: { locale: string }) {
  const o = await adminOverview();
  const d = adminDict(locale).overview;
  const [t, cd, ai, kd, rd] = [getDict(locale), crmDict(locale), aiScoreDict(locale), containersDict(locale), reportsDict(locale)];
  const base = `/${locale}/staff`;
  const { customers: c, orders: r, containers: k } = o;
  const { month: m, today: f } = o.finance;
  const usd = (v: number) => <span dir="ltr" className="text-[22px] tabular-nums">{money(v)}</span>;
  const todaySub = (v: number) => `${d.today} ${money(v)}`;
  const join = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ') || undefined;
  const countries = t.countries as Record<string, string>;

  return (
    <div className="mb-5 flex flex-col gap-5">
      <Group title={d.customers} action={<TextLink href={`${base}/customers`}>{d.viewAll}</TextLink>}>
        <Stat compact tone="primary" icon="user" value={c.today} label={d.newToday} href={`${base}/customers`} />
        <Stat compact icon="calendar" value={c.week} label={d.newWeek} href={`${base}/customers`} />
        <Stat compact icon="user" value={c.month} label={d.newMonth} href={`${base}/customers`}
          sub={join(`${cd.serious.serious} ${c.serious}`, `${cd.serious.not_serious} ${c.notSerious}`, `${cd.notRated} ${c.notRated}`, `${d.aiHigh}: ${c.aiHigh}`)} />
        <Stat compact tone={c.unassigned ? 'accent' : 'plain'} icon="warning" value={c.unassigned} label={d.unassigned} href={`${base}/customers?view=unassigned`} />
      </Group>
      <Card title={d.newest} action={<TextLink href={`${base}/customers`}>{d.viewAll}</TextLink>}>
        <QueueList icon="user" empty={d.noCustomers} items={o.newest.map((x) => ({
          key: x.id, href: `${base}/customers/${x.id}`,
          title: x.companyName ? `${x.fullName} · ${x.companyName}` : x.fullName,
          meta: <>{countries[x.country] ?? x.country} · {since(x.createdAt, locale)} · {x.owner ?? <span className="text-accent-text">{cd.unassigned}</span>}</>,
          // the same badges as the customers list: the employee's rating, then the model's score
          side: (
            <span className="flex flex-wrap items-center justify-end gap-1.5">
              {x.seriousness ? <Badge tone={x.seriousness === 'serious' ? 'success' : 'muted'}>{cd.serious[x.seriousness] ?? x.seriousness}</Badge>
                : x.aiScore == null && <Badge>{cd.notRated}</Badge>}
              {x.aiScore != null && <span title={ai.title}><Badge tone={aiTone(x.aiScore)}><bdi dir="ltr">{ai.badge} {x.aiScore}</bdi></Badge></span>}
            </span>
          ),
        }))} />
      </Card>

      <Group cols={5} title={d.orders} action={<TextLink href={`${base}/orders?queue=all`}>{d.viewAll}</TextLink>}>
        <Stat compact tone="primary" icon="package" value={r.today} label={d.ordersToday} href={`${base}/orders?queue=all`} />
        <Stat compact icon="calendar" value={r.month} label={d.ordersMonth} href={`${base}/orders?queue=all`} />
        <Stat compact icon="check" value={r.completed} label={d.completedMonth} href={`${base}/orders?queue=all`} />
        <Stat compact icon="clock" value={r.open} label={d.openNow} href={`${base}/orders?queue=all`} />
        <Stat compact tone={r.late ? 'accent' : 'plain'} icon="warning" value={r.late} label={d.lateOrders} sub={d.lateOrdersSub} href={`${base}/orders?queue=all`} />
      </Group>

      <Group title={d.containers} action={<TextLink href={`${base}/containers`}>{d.viewAll}</TextLink>}>
        <Stat compact icon="warehouse" value={k.china} label={kd.filters.china} href={`${base}/containers?status=china`} />
        <Stat compact tone="primary" icon="ship" value={k.sea} label={kd.filters.sea} href={`${base}/containers?status=sea`}
          sub={k.etaPassed ? `${k.etaPassed} ${d.etaPassed}` : undefined} />
        <Stat compact icon="container" value={k.arrived} label={kd.filters.arrived} href={`${base}/containers?status=arrived`} />
        <Stat compact tone={k.late ? 'accent' : 'plain'} icon="warning" value={k.late} label={kd.filters.late} sub={d.lateContainersSub} href={`${base}/containers?status=late`} />
      </Group>

      <Group cols={5} title={d.finance} action={<span className="flex flex-wrap gap-x-6 gap-y-2"><TextLink href={`${base}/reports?kind=monthly`}>{d.report}</TextLink><TextLink href={`${base}/debts`}>{d.debts}</TextLink></span>}>
        <Stat compact icon="invoice" value={usd(m.sales.usd)} label={rd.sales} href={`${base}/reports?kind=monthly`}
          sub={join(todaySub(f.sales), m.sales.unconverted.length > 0 && currencyNote(m.sales, locale))} />
        <Stat compact icon="cash" value={usd(m.revenues)} label={rd.revenues} sub={todaySub(f.revenues)} href={`${base}/reports?kind=monthly`} />
        <Stat compact icon="card" value={usd(m.expenses)} label={rd.expenses} sub={todaySub(f.expenses)} href={`${base}/reports?kind=monthly`} />
        <Stat compact tone="primary" icon="percent" value={usd(m.profit)} label={rd.netProfit} sub={todaySub(f.profit)} href={`${base}/reports?kind=monthly`} />
        <Stat compact tone={m.overdueCount ? 'accent' : 'plain'} icon="warning" value={usd(m.remaining.usd)} label={d.unpaid} href={`${base}/debts`}
          sub={join(`${m.remainingCount} ${d.invoices}`, m.overdueCount > 0 && `${d.overdue} ${money(m.overdue.usd)}`, m.remaining.unconverted.length > 0 && currencyNote(m.remaining, locale))} />
      </Group>
    </div>
  );
}
