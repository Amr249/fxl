import { notFound } from 'next/navigation';
import { getDict } from '@/lib/i18n';
import { addressesRepo } from '@/modules/customers/repo';
import { StaffOrderForm, TypeLinks } from '@/modules/leads/components';
import { orderFields } from '@/modules/leads/fields';
import { leadsDict } from '@/modules/leads/i18n';
import { leadsRepo } from '@/modules/leads/repo';
import { ordersRepo } from '@/modules/orders/repo';
import { CONTAINER_INFO, CONTAINER_TYPES, ORDER_TYPES, type OrderType } from '@/modules/orders/schema';
import { requireStaff } from '@/modules/staff/session';
import { Card, PageHead } from '@/ui';

export default async function StaffNewOrderPage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ type?: string }> }) {
  const { locale, id } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale, ['support']);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const c = await leadsRepo.customer(id);
  if (!c || (me.role !== 'admin' && c.ownerId !== me.id)) notFound(); // sales staff enter orders only for their own customers
  const type = (ORDER_TYPES as readonly string[]).includes(sp.type ?? '') ? (sp.type as OrderType) : undefined;
  const d = leadsDict(locale);
  const t = getDict(locale);
  const tabs = t.orders.tabs as Record<string, string>;
  const here = `/${locale}/staff/customers/${c.id}`;
  const [{ cities, ports }, addresses] = type ? await Promise.all([ordersRepo.refData(), addressesRepo.list(c.id)]) : [{ cities: [], ports: [] }, []];

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col">
      <PageHead title={d.newOrder} label={c.accountCode} sub={c.fullName} back={{ href: here, label: c.fullName }} />
      <div className="flex flex-col gap-5">
        <Card label={d.service}>
          <TypeLinks href={`${here}/order`} active={type} types={ORDER_TYPES.map((x) => ({ value: x, label: tabs[x] ?? x }))} />
        </Card>
        {type && (
          <Card title={tabs[type] ?? type}>
            <StaffOrderForm key={type} d={d} locale={locale} customerId={c.id} type={type} cities={cities} ports={ports}
              fields={orderFields(type, locale, t.countries as Record<string, string>, { hasAddresses: addresses.length > 0, company: c.companyName })}
              addresses={addresses.map((a) => ({ id: a.id, country: a.country, label: a.label || a.recipientName }))}
              containerLabels={Object.fromEntries(CONTAINER_TYPES.map((k) => [k, CONTAINER_INFO[k][locale === 'en' ? 'en' : 'ar']]))} />
          </Card>
        )}
      </div>
    </div>
  );
}
