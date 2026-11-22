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
      <PageHead label={t.label} title={k.title} sub={k.sub} />
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <Card>
            <Tracker t={t} />
          </Card>
          <Card>
            <ol className="flex flex-col gap-4">
              {k.steps.map((s, i) => (
                <li key={i} className="flex items-start gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-xs bg-primary text-sm text-white">{i + 1}</span>
                  <span className="pt-1 text-sm leading-relaxed text-body">{s}</span>
                </li>
              ))}
            </ol>
            <p className="mt-5 border-t border-line pt-4 text-xs leading-relaxed text-muted">{k.source}</p>
          </Card>
        </div>
        <Card title={k.mine} action={<TextLink href={`/${locale}/shipments`}>{k.allShipments}</TextLink>}>
          <p className="-mt-2 mb-5 text-sm text-body">{k.mineSub}</p>
          <ShipmentList rows={rows} locale={locale} base={`/${locale}/shipments`} />
        </Card>
      </div>
    </>
  );
}
