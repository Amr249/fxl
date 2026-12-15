import Link from '@/ui/link';
import { getDict } from '@/lib/i18n';
import { stageLabels } from '@/modules/shipments/statuses';
import { cityName, fmtDate } from '@/lib/format';
import { requireCustomer } from '@/modules/auth/session';
import { OrdersTable } from '@/modules/orders/components';
import { KPI, ORDER_STATUSES } from '@/modules/orders/machine';
import { ordersRepo } from '@/modules/orders/repo';
import { navCounts } from '@/modules/notify/counts';
import { ButtonLink, Card, EmptyState, Frame, Icon, StatusBadge, Stat, TextLink, type IconName } from '@/ui';

export default async function Dashboard({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = getDict(locale);
  const c = await requireCustomer(locale);
  const [counts, recent, ships, nav] = await Promise.all([ordersRepo.countByStatus(c.id), ordersRepo.list(c.id, { limit: 6 }), ordersRepo.activeShipments(c.id), navCounts(c.id)]);
  const n = (list: string[]) => counts.filter((r) => list.includes(r.status)).reduce((a, r) => a + r.n, 0);
  const total = counts.reduce((a, r) => a + r.n, 0);
  const st = t.orders.status as Record<string, string>;
  const stage = await stageLabels(locale); // the names the owner chose
  const L = (p: string) => `/${locale}/${p}`;
  const quick: { href: string; text: readonly string[]; icon: IconName }[] = [
    { href: 'orders/new/customs', text: t.dash.qa.customs, icon: 'customs' },
    { href: 'orders/new/purchase', text: t.dash.qa.purchase, icon: 'card' },
    { href: 'orders/new/transport', text: t.dash.qa.transport, icon: 'truck' },
    { href: 'support/new', text: t.dash.qa.ticket, icon: 'chat' },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <p className="flex items-center gap-2 text-xs uppercase tracking-wide text-ink"><span className="size-2 bg-accent" />{t.nav.dashboard}</p>
          <h1 className="text-[28px] leading-tight sm:text-[34px]">{t.dash.hello} {c.fullName.split(' ')[0]}</h1>
        </div>
        <ButtonLink href={L('orders/new/shipping')} variant="accent">{t.dash.newShipping}</ButtonLink>
      </div>

      {/* Overview, three columns from the start side (right in Arabic): data cards, active shipments, quick actions */}
      <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_273px]">
        <Frame cols={2} className="content-start max-sm:grid-cols-2">
          <Stat compact tone="primary" value={n(KPI.action)} label={t.dash.kpiAction} icon="warning" href={L('orders?status=action')} />
          <Stat compact value={n(KPI.review)} label={t.dash.kpiReview} icon="clock" href={L('orders?status=review')} />
          <Stat compact value={ships.length} label={t.dash.kpiTransit} icon="route" href={L('shipments')} />
          <Stat compact value={n(KPI.drafts)} label={t.dash.kpiDrafts} icon="document" href={L('orders?status=draft')} />
          <Stat compact value={nav.unpaidInvoices} label={t.dash.kpiUnpaid} icon="invoice" href={L('invoices')} />
          <Stat compact value={n(['completed'])} label={t.dash.kpiCompleted} icon="check" href={L('orders?status=completed')} />
        </Frame>

        <Card className="min-w-0" label={t.dash.myShipments} title={t.nav.shipments} action={ships.length ? <TextLink href={L('shipments')}>{t.common.view}</TextLink> : null}>
          {ships.length ? (
            <ul className="grid grid-cols-1 gap-[5px]">
              {ships.map((s) => (
                <li key={s.id} className="min-w-0">
                  <Link href={L(`shipments/${s.id}`)} className="flex items-center gap-3 rounded-xs bg-bg p-3 transition-colors hover:bg-tint">
                    <span className="grid size-11 shrink-0 place-items-center rounded-xs bg-primary text-white"><Icon name="route" /></span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <bdi dir="ltr" className="truncate whitespace-nowrap text-ink">{s.trackingNo}</bdi>
                      <span className="truncate text-xs text-muted">{cityName({ nameAr: s.destAr, nameEn: s.destEn }, locale)} · ETA {fmtDate(s.eta, locale)}</span>
                    </span>
                    <span className="shrink-0"><StatusBadge status={s.stage} label={stage[s.stage] ?? s.stage} /></span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <EmptyState icon="route" title={t.dash.noShipments} />}
        </Card>

        <Card className="lg:col-span-2 xl:col-span-1" label={t.dash.quickActions} title={t.dash.quickSub}>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-1">
            {quick.map((q) => (
              <li key={q.href} className="min-w-0">
                <Link href={L(q.href)} title={q.text[0]}
                  className="flex h-11 items-center gap-2.5 rounded-xs bg-bg px-3 text-sm whitespace-nowrap text-ink transition-colors hover:bg-primary hover:text-white">
                  <Icon name={q.icon} size={18} className="shrink-0" />
                  <span className="min-w-0 truncate">{q.text[0]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2" label={t.dash.myOrders} action={total > recent.length ? <TextLink href={L('orders')}>{t.orders.title} ({total})</TextLink> : null}>
          <OrdersTable rows={recent} t={t} locale={locale} />
        </Card>
        <Card label={t.dash.summary} title={`${total} ${t.dash.total}`}>
          <ul className="flex flex-col gap-3">
            {ORDER_STATUSES.filter((s) => s !== 'cancelled' && s !== 'rejected').map((s) => {
              const v = counts.find((r) => r.status === s)?.n ?? 0;
              return (
                <li key={s} className="flex items-center gap-3">
                  <span className="w-36 shrink-0"><StatusBadge status={s} label={st[s]} /></span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-xs bg-bg"><span className="block h-full bg-primary" style={{ width: total ? `${(v / total) * 100}%` : 0 }} /></span>
                  <span className="w-6 text-end text-sm text-ink">{v}</span>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

    </div>
  );
}
