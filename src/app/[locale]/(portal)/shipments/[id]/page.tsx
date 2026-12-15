import { notFound } from 'next/navigation';
import { fill } from '@/lib/i18n';
import { fmtDate } from '@/lib/format';
import { requireCustomer } from '@/modules/auth/session';
import { dict as claimsDict } from '@/modules/claims/i18n';
import { claimsRepo } from '@/modules/claims/repo';
import { claimOpenNow, claimOpensAt } from '@/modules/claims/schema';
import { EventsTimeline, ShipmentInfo, StageBadge, StageStepper } from '@/modules/shipments/components';
import { dict } from '@/modules/shipments/i18n';
import { shipmentsRepo } from '@/modules/shipments/repo';
import { entryDict } from '@/modules/staff-entry/i18n';
import { Badge, ButtonLink, Card, PageHead, TextLink } from '@/ui';

export default async function ShipmentPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const t = dict(locale);
  const c = await requireCustomer(locale);
  if (!/^\d{1,9}$/.test(id)) notFound();
  const d = await shipmentsRepo.detail(Number(id), c.id); // ownership check
  if (!d) notFound();
  const sh = d.shipment;
  const tc = claimsDict(locale);
  const e = entryDict(locale);
  const openClaim = await claimsRepo.openClaimFor(sh.id);
  const claimFrom = claimOpensAt(sh.eta);

  return (
    <>
      <PageHead
        back={{ href: `/${locale}/shipments`, label: t.back }}
        label={t.detail}
        title={sh.trackingNo}
        action={<>
          {/* the shipment belongs to an order FXL staff entered for the customer */}
          {d.orderByStaff && <span title={e.addedByFxlShipHint}><Badge tone="primary">{e.addedByFxl}</Badge></span>}
          <StageBadge stage={sh.stage} locale={locale} />
        </>}
      />
      <div className="flex flex-col gap-5">
        <StageStepper stage={sh.stage} locale={locale} />
        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="lg:col-span-2" title={t.info}
            action={sh.trackingUrl ? <ButtonLink href={sh.trackingUrl} target="_blank" rel="noopener noreferrer" variant="outline" size="sm" icon="external-link">{t.carrierTracking}</ButtonLink> : undefined}>
            <ShipmentInfo sh={sh} route={d} orderMode={d.orderMode} locale={locale} orderLink={{ href: `/${locale}/orders/${d.orderId}`, no: d.orderNo }} />
          </Card>
          <Card title={t.events}>
            <EventsTimeline events={d.events} locale={locale} />
          </Card>
        </div>
        <Card title={tc.claimFromShipment}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-2xl text-sm leading-relaxed text-body">
              {openClaim ? fill(tc.hasOpen, { no: openClaim.claimNo })
                : !claimFrom ? tc.noEta
                : claimOpenNow(sh.eta) ? `${tc.ruleCap} ${tc.readyNow}`
                : fill(tc.notYet, { date: fmtDate(claimFrom, locale) })}
            </p>
            {openClaim
              ? <TextLink href={`/${locale}/claims/${openClaim.id}`}>{tc.openExisting}</TextLink>
              : <TextLink href={`/${locale}/claims/new?shipment=${sh.id}`}>{tc.openClaimLink}</TextLink>}
          </div>
        </Card>
      </div>
    </>
  );
}
