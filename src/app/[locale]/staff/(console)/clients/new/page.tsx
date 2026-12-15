import { NewCustomerForm } from '@/modules/staff-entry/components';
import { entryDict } from '@/modules/staff-entry/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Card, PageHead } from '@/ui';

/** Operations add a customer by hand; saving continues to a new shipment for them. */
export default async function OpsNewCustomerPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const me = await requireStaff(locale, ['ops']);
  const d = entryDict(locale);
  const back = me.role === 'admin' ? { href: `/${locale}/staff/shipments`, label: d.shipments } : { href: `/${locale}/staff/clients`, label: d.customers };
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col">
      <PageHead title={d.addCustomer} back={back} />
      <Card><NewCustomerForm d={d} locale={locale} flow="shipment" base={`/${locale}/staff/shipments/new`} submit={d.saveAndShip} /></Card>
    </div>
  );
}
