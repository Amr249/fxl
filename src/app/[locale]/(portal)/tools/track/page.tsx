import { requireCustomer } from '@/modules/auth/session';
import { ShipmentList } from '@/modules/shipments/components';
import { shipmentsRepo } from '@/modules/shipments/repo';
import { dict } from '@/modules/tools/i18n';
import { Tracker } from '@/modules/tools/tracker';
import { Card, PageHead, TextLink } from '@/ui';

export default async function TrackPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const c = await requireCustomer(locale);
  const t = dict(locale);
  const k = t.track;
  const rows = await shipmentsRepo.customerList(c.id, 'active');

  return (
    <>
      <PageHead title={k.title} />
      <div className="flex flex-col gap-5">
        <Card>
          <Tracker t={t} />
        </Card>
        <Card title={k.mine} action={<TextLink href={`/${locale}/shipments`}>{k.allShipments}</TextLink>}>
          <ShipmentList rows={rows} locale={locale} base={`/${locale}/shipments`} />
        </Card>
      </div>
    </>
  );
}
