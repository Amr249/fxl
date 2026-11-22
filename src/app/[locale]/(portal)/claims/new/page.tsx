import { fmtDate } from '@/lib/format';
import { fmtAmount } from '@/modules/notify/templates';
import { requireCustomer } from '@/modules/auth/session';
import { ClaimRules } from '@/modules/claims/components';
import { NewClaimForm, type ClaimShipmentOption } from '@/modules/claims/forms';
import { dict } from '@/modules/claims/i18n';
import { customerClaimOptions } from '@/modules/claims/service';
import { Alert, PageHead } from '@/ui';

export default async function NewClaimPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ shipment?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = dict(locale);
  const c = await requireCustomer(locale);
  const rows = await customerClaimOptions(c.id);
  const options: ClaimShipmentOption[] = rows.map((r) => ({
    id: r.id, trackingNo: r.trackingNo, orderNo: r.orderNo, state: r.state,
    etaText: r.eta ? fmtDate(r.eta, locale) : null, opensAtText: r.opensAt ? fmtDate(r.opensAt, locale) : null,
    openClaim: r.openClaim ? { id: r.openClaim.id, claimNo: r.openClaim.claimNo } : null,
    costText: r.cost ? fmtAmount(r.cost.amount, r.cost.currency) ?? null : null,
    capText: r.cap ? fmtAmount(r.cap.amount, r.cap.currency) ?? null : null,
    currency: r.cost?.currency ?? null,
  }));
  const wanted = Number(sp.shipment);
  const defaultShipment = options.find((o) => o.id === wanted)?.id;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <PageHead title={t.newTitle} sub={t.newSub} back={{ href: `/${locale}/claims`, label: t.back }} />
      <ClaimRules t={t} />
      {options.length
        ? <NewClaimForm t={t} locale={locale} shipments={options} defaultShipment={defaultShipment} />
        : <Alert tone="info">{t.noShipments}</Alert>}
    </div>
  );
}
