import { fmtDate } from '@/lib/format';
import { getDict } from '@/lib/i18n';
import { AdminOverview } from '@/modules/admin/overview-ui';
import { dueState } from '@/modules/crm/dates';
import { ContainerSpaceCard, LateContainersCard } from '@/modules/containers/ui';
import { crmDict } from '@/modules/crm/i18n';
import { crmRepo } from '@/modules/crm/repo';
import { HandoffInbox } from '@/modules/handoff/inbox';
import { KpiStrip, OpsStrip } from '@/modules/performance/components';
import { financeHome } from '@/modules/reports/home';
import { dict as reportsDict } from '@/modules/reports/i18n';
import { currencyNote, money } from '@/modules/reports/sections';
import { dict } from '@/modules/staff/i18n';
import { staffRepo } from '@/modules/staff/repo';
import { canSee, requireStaff, type StaffArea } from '@/modules/staff/session';
import { QueueList, since } from '@/modules/staff/ui';
import { supportRepo } from '@/modules/support/repo';
import { tasksDict, taskTitle } from '@/modules/tasks/i18n';
import { tasksRepo } from '@/modules/tasks/repo';
import { TaskDue } from '@/modules/tasks/ui';
import { IncompleteGoodsCard } from '@/modules/warehouse/ops-views';
import { Card, Frame, Money, PageHead, Stat, StatusBadge, TextLink } from '@/ui';

export default async function StaffDashboard({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const me = await requireStaff(locale);
  const see = (a: StaffArea) => canSee(me.role, a);
  const sales = me.role === 'admin' || me.role === 'support';
  const t = getDict(locale);
  const d = dict(locale);
  const cd = crmDict(locale);
  const mine = me.role === 'support' ? me.id : undefined; // a sales employee: their own customers only
  const td = tasksDict(locale);
  const accountant = me.role === 'finance' || me.role === 'admin';
  const rd = reportsDict(locale);
  const [q, due, myTickets, myTasks, lateTasks, fin] = await Promise.all([
    staffRepo.dashboard(me.role === 'support' ? me.id : undefined),
    sales ? crmRepo.dueList(mine, 8) : [],
    mine ? supportRepo.openForStaff(mine, 5) : null,
    tasksRepo.dueFor(me.id, 5),
    me.role === 'admin' ? tasksRepo.overdueAll(5) : [],
    accountant ? financeHome() : null,
  ]);
  const tickets = myTickets?.rows ?? q.tickets;
  const openTickets = myTickets?.total ?? q.stats.openTickets;
  const base = `/${locale}/staff`;
  const st = t.orders.status as Record<string, string>;
  const who = (name: string, company: string | null) => (company ? `${name} · ${company}` : name);

  const orderItems = (rows: typeof q.awaiting) => rows.map((o) => ({
    key: o.id, href: `${base}/orders/${o.id}`,
    title: <><bdi dir="ltr">{o.orderNo}</bdi> · {who(o.customer, o.company)}</>,
    meta: `${d.dash.waiting} ${since(o.submittedAt ?? o.updatedAt, locale)}`,
  }));

  return (
    <>
      <PageHead title={d.dash.title} />
      {me.role === 'admin' && <AdminOverview locale={locale} />}

      <Frame cols={3}>
        {sales && <Stat tone="primary" icon="calculator" value={q.stats.awaitingPricing} label={d.dash.awaitingPricing} href={`${base}/orders?queue=awaiting_pricing`} />}
        {sales && <Stat icon="warning" value={q.stats.needsAction} label={d.dash.needsAction} href={`${base}/orders?queue=needs_action`} />}
        {see('payments') && <Stat tone="accent" icon="cash" value={q.stats.paymentsToReview} label={d.dash.paymentsToReview} href={`${base}/payments`} />}
        {see('tickets') && <Stat icon="chat" value={openTickets} label={d.dash.openTickets} href={`${base}/tickets`} />}
        {see('shipments') && <Stat icon="ship" value={q.stats.inTransit} label={d.dash.inTransit} href={`${base}/shipments`} />}
        {see('warehouse') && <IncompleteGoodsCard locale={locale} />}
      </Frame>
      {fin && (
        <div className="mt-5">
          <Frame cols={4}>
            <Stat compact icon="invoice" value={fin.drafts} label={rd.home.drafts} href={`${base}/invoices?status=draft`} />
            <Stat compact icon="warning" value={fin.overdueCount} label={rd.home.overdue} href={`${base}/debts`}
              sub={[`${money(fin.overdue.usd)} USD`, currencyNote(fin.overdue, locale)].filter(Boolean).join(' · ')} />
            <Stat compact icon="clock" value={fin.pendingExpenses} label={rd.home.pendingExpenses} />
            <Stat compact icon="cash" label={`${rd.home.receivedToday} (${rd.usd})`} href={`${base}/reports?kind=daily`}
              value={<span dir="ltr" className="text-[28px] tabular-nums">{money(fin.receivedToday.usd)}</span>} sub={currencyNote(fin.receivedToday, locale) || undefined} />
          </Frame>
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 px-1 text-sm">
            <TextLink href={`${base}/invoices?status=draft`}>{rd.home.linkDrafts}</TextLink>
            <TextLink href={`${base}/debts`}>{rd.home.linkDebts}</TextLink>
            <TextLink href={`${base}/reports`}>{rd.home.linkReports}</TextLink>
          </div>
        </div>
      )}
      {me.role === 'support' && <div className="mt-5"><KpiStrip locale={locale} staffId={me.id} /></div>}
      {me.role === 'ops' && <div className="mt-5"><OpsStrip locale={locale} staffId={me.id} /></div>}
      {(me.role === 'ops' || me.role === 'admin') && <div className="mt-5"><HandoffInbox locale={locale} staffId={me.id} /></div>}
      {(me.role === 'ops' || me.role === 'admin') && <div className="mt-5 grid gap-5 lg:grid-cols-2"><ContainerSpaceCard locale={locale} /><LateContainersCard locale={locale} /></div>}

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card title={td.myDue} action={<TextLink href={`${base}/tasks`}>{td.viewAll}</TextLink>}>
          <QueueList icon="check" empty={td.noDue} items={myTasks.map((k) => ({
            key: k.id, href: `${base}/tasks`,
            title: taskTitle(td, k),
            meta: k.kind === 'manual' ? k.customer : undefined,
            side: <TaskDue d={td} locale={locale} task={k} />,
          }))} />
        </Card>
        {me.role === 'admin' && (
        <Card title={td.lateAll} action={<TextLink href={`${base}/tasks?tab=all&status=overdue`}>{td.viewAll}</TextLink>}>
          <QueueList icon="warning" empty={td.noLate} items={lateTasks.map((k) => ({
            key: k.id, href: `${base}/tasks?tab=all&status=overdue`,
            title: taskTitle(td, k),
            meta: k.assignee,
            side: <TaskDue d={td} locale={locale} task={k} />,
          }))} />
        </Card>
        )}
        {sales && (
        <Card label={d.dash.awaitingPricing} title={d.dash.oldestPricing} action={<TextLink href={`${base}/orders?queue=awaiting_pricing`}>{d.dash.viewAll}</TextLink>}>
          <QueueList items={orderItems(q.awaiting)} empty={d.dash.empty} icon="calculator" />
        </Card>
        )}
        {sales && (
        <Card label={d.dash.needsAction} title={d.dash.oldestAction} action={<TextLink href={`${base}/orders?queue=needs_action`}>{d.dash.viewAll}</TextLink>}>
          <QueueList items={orderItems(q.needsAction)} empty={d.dash.empty} icon="warning" />
        </Card>
        )}
        {sales && (
        <Card title={cd.dueFollowUps} action={<TextLink href={`${base}/customers?view=due`}>{cd.viewAll}</TextLink>}>
          <QueueList icon="calendar" empty={cd.noDue} items={due.map((c) => {
            const late = dueState(c.followUpAt) === 'overdue';
            return {
              key: c.id, href: `${base}/customers/${c.id}`,
              title: who(c.fullName, c.companyName),
              side: <span className={late ? 'text-accent-text' : 'text-primary'}>{late ? `${cd.overdue} · ` : ''}{fmtDate(c.followUpAt, locale)}</span>,
            };
          })} />
        </Card>
        )}
        {see('payments') && (
        <Card label={d.dash.paymentsToReview} title={d.dash.oldestPayments} action={<TextLink href={`${base}/payments`}>{d.dash.viewAll}</TextLink>}>
          <QueueList icon="cash" empty={d.dash.empty} items={q.payments.map((p) => ({
            key: p.id, href: `${base}/payments`,
            title: <><bdi dir="ltr">{p.invoiceNo}</bdi> · {p.customer}</>,
            meta: `${d.dash.waiting} ${since(p.createdAt, locale)}`,
            side: <Money amount={p.amount} currency={p.currency} className="text-sm text-ink" />,
          }))} />
        </Card>
        )}
        {see('tickets') && (
        <Card label={d.dash.openTickets} title={d.dash.oldestTickets} action={<TextLink href={`${base}/tickets`}>{d.dash.viewAll}</TextLink>}>
          <QueueList icon="chat" empty={d.dash.empty} items={tickets.map((k) => ({
            key: k.id, href: `${base}/tickets/${k.id}`,
            title: <><bdi dir="ltr">{k.ticketNo}</bdi> · {k.subject}</>,
            meta: `${k.customer} · ${d.dash.waiting} ${since(k.lastMessageAt, locale)}`,
          }))} />
        </Card>
        )}
        {see('orders') && (
        <Card title={d.dash.todayOrders} action={<TextLink href={`${base}/orders?queue=all`}>{d.dash.viewAll}</TextLink>}>
          <QueueList icon="package" empty={d.dash.empty} items={q.newOrders.map((o) => ({
            key: o.id, href: `${base}/orders/${o.id}`,
            title: <><bdi dir="ltr">{o.orderNo}</bdi> · {who(o.customer, o.company)}</>,
            meta: fmtDate(o.submittedAt, locale, true),
            side: <StatusBadge status={o.status} label={st[o.status] ?? o.status} />,
          }))} />
        </Card>
        )}
      </div>
    </>
  );
}
