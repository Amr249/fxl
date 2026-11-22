import { notFound } from 'next/navigation';
import { getDict } from '@/lib/i18n';
import { requireCustomer } from '@/modules/auth/session';
import { addressesRepo } from '@/modules/customers/repo';
import { CustomsForm } from '@/modules/orders/customs-form';
import { dict } from '@/modules/orders/i18n';
import { PurchaseForm } from '@/modules/orders/purchase-form';
import { ordersRepo } from '@/modules/orders/repo';
import { ORDER_TYPES, type OrderType } from '@/modules/orders/schema';
import { ShippingForm } from '@/modules/orders/shipping-form';
import { TransportForm } from '@/modules/orders/transport-form';
import { ServiceForm } from '@/modules/services/registry';
import { warehouseRepo } from '@/modules/warehouse/repo';
import { parseReceiptIds } from '@/modules/warehouse/schema';
import { PageHead } from '@/ui';

export default async function NewOrderPage({ params, searchParams }: { params: Promise<{ locale: string; type: string }>; searchParams: Promise<{ receipts?: string | string[] }> }) {
  const { locale, type: raw } = await params;
  const sp = await searchParams;
  if (!(ORDER_TYPES as readonly string[]).includes(raw)) notFound();
  const type = raw as OrderType;
  const t = getDict(locale);
  const m = dict(locale);
  const c = await requireCustomer(locale);
  const [{ cities, ports }, addresses] = await Promise.all([ordersRepo.refData(), addressesRepo.list(c.id)]);
  // China warehouse parcels picked on /warehouse (?receipts=id,id): only the customer's own, still in stock
  const receiptIds = type === 'shipping' ? parseReceiptIds(sp.receipts) : [];
  const receipts = (await warehouseRepo.ownByIds(c.id, receiptIds)).filter((r) => r.status === 'in_stock' && !r.orderId)
    .map((r) => ({ id: r.id, receiptNo: r.receiptNo, cartons: r.cartons, weightKg: r.weightKg, cbm: r.cbm, supplierName: r.supplierName }));

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col">
      <PageHead label={t.services[type][0]} title={m.titles[type]} sub={m.subs[type]} back={{ href: `/${locale}/orders`, label: t.orders.title }} />
      {type === 'shipping' && <ShippingForm t={t} locale={locale} cities={cities} ports={ports} addresses={addresses} receipts={receipts} />}
      {type === 'customs' && <CustomsForm t={t} locale={locale} ports={ports} addresses={addresses} company={c.companyName} />}
      {type === 'purchase' && <PurchaseForm t={t} locale={locale} cities={cities} addresses={addresses} />}
      {type === 'transport' && <TransportForm t={t} locale={locale} cities={cities.filter((x) => x.country !== 'CN')} addresses={addresses} />}
      <ServiceForm type={type} t={t} locale={locale} cities={cities} ports={ports} addresses={addresses} />
    </div>
  );
}
