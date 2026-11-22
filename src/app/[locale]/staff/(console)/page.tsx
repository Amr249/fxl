import { fmtDate } from '@/lib/format';
import { getDict } from '@/lib/i18n';
import { dict } from '@/modules/staff/i18n';
import { staffRepo } from '@/modules/staff/repo';
import { requireStaff } from '@/modules/staff/session';
import { QueueList, since } from '@/modules/staff/ui';
import { Card, Frame, Money, PageHead, Stat, StatusBadge, TextLink } from '@/ui';

export default async function StaffDashboard({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requireStaff(locale);
  const t = getDict(locale);
  const d = dict(locale);
  const q = await staffRepo.dashboard();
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
      <PageHead label={d.dash.label} title={d.dash.title} sub={d.dash.sub} />

      <Frame cols={3} className="xl:grid-cols-5">
        <Stat tone="primary" icon="calculator" value={q.stats.awaitingPricing} label={d.dash.awaitingPricing} href={`${base}/orders?queue=awaiting_pricing`} />
        <Stat icon="warning" value={q.stats.needsAction} label={d.dash.needsAction} href={`${base}/orders?queue=needs_action`} />
        <Stat tone="accent" icon="cash" value={q.stats.paymentsToReview} label={d.dash.paymentsToReview} href={`${base}/payments`} />
        <Stat icon="chat" value={q.stats.openTickets} label={d.dash.openTickets} href={`${base}/tickets`} />
        <Stat icon="ship" value={q.stats.inTransit} label={d.dash.inTransit} href={`${base}/shipments`} />
      </Frame>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card label={d.dash.awaitingPricing} title={d.dash.oldestPricing} action={<TextLink href={`${base}/orders?queue=awaiting_pricing`}>{d.dash.viewAll}</TextLink>}>
          <QueueList items={orderItems(q.awaiting)} empty={d.dash.empty} icon="calculator" />
        </Card>
        <Card label={d.dash.needsAction} title={d.dash.oldestAction} action={<TextLink href={`${base}/orders?queue=needs_action`}>{d.dash.viewAll}</TextLink>}>
          <QueueList items={orderItems(q.needsAction)} empty={d.dash.empty} icon="warning" />
        </Card>
        <Card label={d.dash.paymentsToReview} title={d.dash.oldestPayments} action={<TextLink href={`${base}/payments`}>{d.dash.viewAll}</TextLink>}>
          <QueueList icon="cash" empty={d.dash.empty} items={q.payments.map((p) => ({
            key: p.id, href: `${base}/payments`,
            title: <><bdi dir="ltr">{p.invoiceNo}</bdi> · {p.customer}</>,
            meta: `${d.dash.waiting} ${since(p.createdAt, locale)}`,
            side: <Money amount={p.amount} currency={p.currency} className="text-sm text-ink" />,
          }))} />
        </Card>
        <Card label={d.dash.openTickets} title={d.dash.oldestTickets} action={<TextLink href={`${base}/tickets`}>{d.dash.viewAll}</TextLink>}>
          <QueueList icon="chat" empty={d.dash.empty} items={q.tickets.map((k) => ({
            key: k.id, href: `${base}/tickets/${k.id}`,
            title: <><bdi dir="ltr">{k.ticketNo}</bdi> · {k.subject}</>,
            meta: `${k.customer} · ${d.dash.waiting} ${since(k.lastMessageAt, locale)}`,
          }))} />
        </Card>
        <Card title={d.dash.todayOrders} action={<TextLink href={`${base}/orders?queue=all`}>{d.dash.viewAll}</TextLink>}>
          <QueueList icon="package" empty={d.dash.empty} items={q.newOrders.map((o) => ({
            key: o.id, href: `${base}/orders/${o.id}`,
            title: <><bdi dir="ltr">{o.orderNo}</bdi> · {who(o.customer, o.company)}</>,
            meta: fmtDate(o.submittedAt, locale, true),
            side: <StatusBadge status={o.status} label={st[o.status] ?? o.status} />,
          }))} />
        </Card>
        <Card title={d.dash.todayCustomers} action={<TextLink href={`${base}/customers`}>{d.dash.viewAll}</TextLink>}>
          <QueueList icon="user" empty={d.dash.empty} items={q.newCustomers.map((c) => ({
            key: c.id, href: `${base}/customers/${c.id}`,
            title: who(c.fullName, c.companyName),
            meta: <><bdi dir="ltr">{c.accountCode}</bdi> · {(t.countries as Record<string, string>)[c.country] ?? c.country}</>,
            side: <span className="text-muted">{fmtDate(c.createdAt, locale, true)}</span>,
          }))} />
        </Card>
      </div>
    </>
  );
}
