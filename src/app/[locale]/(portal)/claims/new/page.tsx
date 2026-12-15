import { requireCustomer } from '@/modules/auth/session';
import { ClaimRules } from '@/modules/claims/components';
import { NewClaimForm } from '@/modules/claims/forms';
import { dict } from '@/modules/claims/i18n';
import { claimFormOptions } from '@/modules/claims/options';
import { Alert, PageHead } from '@/ui';

export default async function NewClaimPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ shipment?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = dict(locale);
  const c = await requireCustomer(locale);
  const options = await claimFormOptions(c.id, locale);
  const wanted = Number(sp.shipment);
  const defaultShipment = options.find((o) => o.id === wanted)?.id;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <PageHead title={t.newTitle} back={{ href: `/${locale}/claims`, label: t.back }} />
      <ClaimRules t={t} />
      {options.length
        ? <NewClaimForm t={t} locale={locale} shipments={options} defaultShipment={defaultShipment} />
        : <Alert tone="info">{t.noShipments}</Alert>}
    </div>
  );
}
