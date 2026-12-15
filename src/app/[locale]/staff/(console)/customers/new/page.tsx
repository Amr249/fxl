import { crmDict, SOURCES } from '@/modules/crm/i18n';
import { crmRepo } from '@/modules/crm/repo';
import { LeadForm } from '@/modules/leads/components';
import { leadsDict } from '@/modules/leads/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Card, PageHead } from '@/ui';

export default async function NewCustomerPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const me = await requireStaff(locale, ['support']);
  const d = leadsDict(locale);
  const c = crmDict(locale);
  const owners = me.role === 'admin' ? await crmRepo.owners() : undefined;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col">
      <PageHead title={d.newCustomer} back={{ href: `/${locale}/staff/customers`, label: d.customers }} />
      <Card>
        <LeadForm d={d} locale={locale} me={me.id} owners={owners} sources={SOURCES.map((s) => ({ value: s, label: c.sources[s] }))} />
      </Card>
    </div>
  );
}
