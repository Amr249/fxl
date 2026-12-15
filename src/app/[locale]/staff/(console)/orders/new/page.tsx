import Link from '@/ui/link';
import { notFound } from 'next/navigation';
import { getDict } from '@/lib/i18n';
import { canOpenCustomer } from '@/modules/crm/access';
import { addressesRepo } from '@/modules/customers/repo';
import { CustomsForm } from '@/modules/orders/customs-form';
import type { StaffMode } from '@/modules/orders/form-bits';
import { PurchaseForm } from '@/modules/orders/purchase-form';
import { ordersRepo } from '@/modules/orders/repo';
import { ShippingForm } from '@/modules/orders/shipping-form';
import { TransportForm } from '@/modules/orders/transport-form';
import { canPick, isUuid } from '@/modules/staff-entry/access';
import { staffCustomsAction, staffPurchaseAction, staffShippingAction, staffTransportAction } from '@/modules/staff-entry/actions';
import { entryDict } from '@/modules/staff-entry/i18n';
import { CustomerPicker, pageOf, PickedCustomer } from '@/modules/staff-entry/picker';
import { entryRepo } from '@/modules/staff-entry/repo';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { ReceiptPicker } from '@/modules/warehouse/components';
import { warehouseRepo } from '@/modules/warehouse/repo';
import { parseReceiptIds } from '@/modules/warehouse/schema';
import { ReceiptCard } from '@/modules/warehouse/views';
import { Card, PageHead, TextLink, cx } from '@/ui';

// The four request types with their own portal forms; the other services keep the sales entry page of the customer file.
const TYPES = ['shipping', 'customs', 'purchase', 'transport'] as const;
type EntryType = (typeof TYPES)[number];
const ACTIONS = { shipping: staffShippingAction, customs: staffCustomsAction, purchase: staffPurchaseAction, transport: staffTransportAction };

/** New order entered by staff (every console role): customer → order type → the customer portal's own form. */
export default async function StaffNewOrderPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ customer?: string; type?: string; receipts?: string | string[]; q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale);
  const d = entryDict(locale);
  const t = getDict(locale);
  const base = `/${locale}/staff/orders/new`;
  const head = <PageHead title={d.newOrder} back={{ href: `/${locale}/staff/orders`, label: d.orders }} />;

  if (!sp.customer) return (
    <div className="mx-auto flex w-full max-w-5xl flex-col">
      {head}
      <CustomerPicker locale={locale} me={me} base={base} flow="order" q={(sp.q ?? '').trim().slice(0, 80)} page={pageOf(sp.page)} />
    </div>
  );

  const c = isUuid(sp.customer) ? await entryRepo.customer(sp.customer) : null;
  if (!c || !canPick(me, c.ownerId)) notFound(); // sales staff enter orders only for the customers they may open
  const type = TYPES.find((x) => x === sp.type) as EntryType | undefined;
  const here = `${base}?customer=${c.id}`;
  const tabs = t.orders.tabs as Record<string, string>;
  const [{ cities, ports }, addresses] = type ? await Promise.all([ordersRepo.refData(), addressesRepo.list(c.id)]) : [{ cities: [], ports: [] }, []];
  const staff: StaffMode | undefined = type && { customerId: c.id, cancelHref: here, ackLabel: d.ack, submitLabel: d.createOrder, action: ACTIONS[type] };
  // the customer's goods in the China warehouse: picked first, then the form is filled in for them
  const picked = type === 'shipping' ? (await warehouseRepo.ownByIds(c.id, parseReceiptIds(sp.receipts))).filter((r) => r.status === 'in_stock' && !r.orderId) : [];
  const stock = type === 'shipping' && !picked.length ? (await warehouseRepo.customerPage(c.id, 'in_stock', 1, 500)).rows.map((x) => x.r) : [];
  const photos = stock.length ? await warehouseRepo.photos(stock.map((r) => r.id), { customerView: true }) : [];
  const sd = staffDict(locale);
  // the sales entry page (all ten services, no uploads) is open to sales and management for the customers they may open
  const more = (me.role === 'admin' || me.role === 'support') && canOpenCustomer(me, c.ownerId);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col">
      {head}
      <div className="flex flex-col gap-5">
        <PickedCustomer locale={locale} base={base} c={c} />
        <Card label={`02 · ${d.stepType}`} action={more ? <TextLink href={`/${locale}/staff/customers/${c.id}/order`}>{d.otherServices}</TextLink> : undefined}>
          <div className="flex flex-wrap gap-2">
            {TYPES.map((x) => (
              <Link key={x} href={`${here}&type=${x}`} scroll={false} aria-current={x === type ? 'true' : undefined}
                className={cx('rounded-xs px-4 py-2 text-sm', x === type ? 'bg-primary text-white' : 'bg-bg text-ink hover:bg-tint hover:text-primary')}>{tabs[x] ?? x}</Link>
            ))}
          </div>
        </Card>
        {stock.length > 0 && (
          <Card title={d.stock}>
            <ReceiptPicker locale={locale} pager={sd.pager} noMatch={sd.search.none} to={`${here}&type=shipping`} receipts={stock.map((r) => ({
              id: r.id, find: [r.receiptNo, r.supplierName, r.description, r.courierTrackingNo].filter(Boolean).join(' '), cartons: r.cartons,
              card: <ReceiptCard r={r} photos={photos.filter((p) => p.refId === r.id)} locale={locale} />,
            }))} />
          </Card>
        )}
        {type === 'shipping' && <ShippingForm key={`${type}-${picked.map((r) => r.id).join()}`} receipts={picked.map((r) => ({ id: r.id, receiptNo: r.receiptNo, cartons: r.cartons, weightKg: r.weightKg, cbm: r.cbm, supplierName: r.supplierName }))} t={t} locale={locale} cities={cities} ports={ports} addresses={addresses} staff={staff} />}
        {type === 'customs' && <CustomsForm key={type} t={t} locale={locale} ports={ports} addresses={addresses} company={c.companyName} staff={staff} />}
        {type === 'purchase' && <PurchaseForm key={type} t={t} locale={locale} cities={cities} addresses={addresses} staff={staff} />}
        {type === 'transport' && <TransportForm key={type} t={t} locale={locale} cities={cities.filter((x) => x.country !== 'CN')} addresses={addresses} staff={staff} />}
      </div>
    </div>
  );
}
