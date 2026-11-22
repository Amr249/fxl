import { notFound } from 'next/navigation';
import { getDict } from '@/lib/i18n';
import { EventsTimeline, ShipmentInfo, StageBadge, StageStepper } from '@/modules/shipments/components';
import { AddEventForm } from '@/modules/shipments/forms';
import { dict } from '@/modules/shipments/i18n';
import { getTrackingProvider } from '@/modules/shipments/provider';
import { shipmentsRepo } from '@/modules/shipments/repo';
import { riyadhInput } from '@/modules/shipments/stages';
import { requireStaff } from '@/modules/staff/session';
import { ButtonLink, Card, InfoGrid, PageHead, StatusBadge, TextLink } from '@/ui';

export default async function StaffShipmentPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  await requireStaff(locale);
  if (!/^\d{1,9}$/.test(id)) notFound();
  const d = await shipmentsRepo.detail(Number(id), null);
  if (!d) notFound();
  const t = dict(locale);
  const g = getDict(locale);
  const sh = d.shipment;
  const provider = getTrackingProvider();

  return (
    <>
      <PageHead
        back={{ href: `/${locale}/staff/shipments`, label: t.staff.back }}
        label={t.detail}
        title={sh.trackingNo}
        action={<StageBadge stage={sh.stage} locale={locale} />}
      />
      <div className="flex flex-col gap-5">
        <StageStepper stage={sh.stage} locale={locale} />
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
            <Card title={t.info}
              action={sh.trackingUrl ? <ButtonLink href={sh.trackingUrl} target="_blank" rel="noopener noreferrer" variant="outline" size="sm" icon="external-link">{t.carrierTracking}</ButtonLink> : undefined}>
              <ShipmentInfo sh={sh} route={d} orderMode={d.orderMode} locale={locale} orderLink={{ href: `/${locale}/staff/orders/${d.orderId}`, no: d.orderNo }} />
            </Card>
            <Card label={t.staff.customer} title={d.customerName}>
              <InfoGrid cols={3} items={[
                { label: g.dash.accountCode, value: <bdi dir="ltr">{d.accountCode}</bdi> },
                { label: t.order, value: <TextLink href={`/${locale}/staff/orders/${d.orderId}`}><bdi dir="ltr">{d.orderNo}</bdi></TextLink> },
                { label: g.orders.colStatus, value: <StatusBadge status={d.orderStatus} label={(g.orders.status as Record<string, string>)[d.orderStatus] ?? d.orderStatus} /> },
                { label: t.staff.provider, value: provider.id === 'manual' ? t.staff.providerManual : provider.id },
              ]} />
            </Card>
          </div>
          <aside className="flex flex-col gap-5">
            <Card title={t.staff.addEvent}>
              <p className="mb-4 text-sm text-body">{t.staff.addEventSub}</p>
              <AddEventForm key={`${sh.stage}-${d.events.length}`} locale={locale} shipmentId={sh.id} currentStage={sh.stage} now={riyadhInput(new Date())} />
            </Card>
            <Card title={t.events}>
              <EventsTimeline events={d.events} locale={locale} staff />
            </Card>
          </aside>
        </div>
      </div>
    </>
  );
}
