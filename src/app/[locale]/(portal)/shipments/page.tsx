import { requireCustomer } from '@/modules/auth/session';
import { ShipmentList } from '@/modules/shipments/components';
import { dict } from '@/modules/shipments/i18n';
import { shipmentsRepo } from '@/modules/shipments/repo';
import { Card, PageHead, TabLinks } from '@/ui';

const FILTERS = ['active', 'delivered', 'all'] as const;

export default async function ShipmentsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ f?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = dict(locale);
  const c = await requireCustomer(locale);
  const f = (FILTERS as readonly string[]).includes(sp.f ?? '') ? (sp.f as (typeof FILTERS)[number]) : 'active';
  const [rows, counts] = await Promise.all([shipmentsRepo.customerList(c.id, f), shipmentsRepo.customerCounts(c.id)]);
  const base = `/${locale}/shipments`;

  return (
    <>
      <PageHead title={t.title} sub={t.sub} />
      <div className="flex flex-col gap-5">
        <TabLinks tabs={FILTERS.map((k) => ({ href: `${base}?f=${k}`, label: t.tabs[k], active: f === k, count: counts[k] }))} />
        <Card>
          <ShipmentList rows={rows} locale={locale} base={base} />
        </Card>
      </div>
    </>
  );
}
