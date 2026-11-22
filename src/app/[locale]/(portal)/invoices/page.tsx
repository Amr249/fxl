import { fill } from '@/lib/i18n';
import { requireCustomer } from '@/modules/auth/session';
import { InvoicesTable } from '@/modules/billing/components';
import { dict } from '@/modules/billing/i18n';
import { billingRepo, type InvoiceTab } from '@/modules/billing/repo';
import { Card, EmptyState, Frame, Money, PageHead, Stat, TabLinks } from '@/ui';

const TABS: InvoiceTab[] = ['unpaid', 'paid', 'all'];

export default async function InvoicesPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = dict(locale);
  const c = await requireCustomer(locale);
  const tab: InvoiceTab = TABS.includes(sp.tab as InvoiceTab) ? (sp.tab as InvoiceTab) : 'unpaid';
  const [rows, k, unpaidRows] = await Promise.all([billingRepo.listForCustomer(c.id, tab), billingRepo.customerKpis(c.id), billingRepo.listForCustomer(c.id, 'unpaid')]);

  const main = k.byCurrency.find((x) => Number(x.due) > 0)?.currency ?? k.byCurrency[0]?.currency ?? 'SAR';
  const due = k.byCurrency.find((x) => x.currency === main);
  const otherDue = k.byCurrency.filter((x) => x.currency !== main && Number(x.due) > 0);
  const paidMain = k.paidYear.find((x) => x.currency === main)?.paid ?? '0';
  const open = k.byCurrency.reduce((a, x) => a + x.open, 0);
  const overdue = k.byCurrency.reduce((a, x) => a + x.overdue, 0);

  return (
    <>
      <PageHead label={t.label} title={t.title} sub={t.sub} />
      <Frame cols={3} className="mb-6">
        <Stat tone="primary" icon="invoice" label={t.kpi.due} value={<Money amount={due?.due ?? 0} currency={main} className="text-[32px]" />}
          sub={otherDue.length ? otherDue.map((x) => `${Number(x.due).toFixed(2)} ${x.currency}`).join(' · ') : t.kpi.dueSub} />
        <Stat icon="cash" label={t.kpi.paidYear} value={<Money amount={paidMain} currency={main} className="text-[32px]" />} />
        <Stat tone={overdue > 0 ? 'accent' : 'plain'} icon="clock" label={t.kpi.unpaid} value={open} sub={overdue ? fill(t.kpi.overdueSub, { n: overdue }) : t.kpi.noneOverdue} href={`/${locale}/invoices?tab=unpaid`} />
      </Frame>
      <div className="mb-4">
        <TabLinks tabs={TABS.map((x) => ({ href: `/${locale}/invoices?tab=${x}`, label: t.tabs[x], active: x === tab, count: x === 'unpaid' ? unpaidRows.length : undefined }))} />
      </div>
      <Card>
        <InvoicesTable rows={rows} t={t} locale={locale} hrefBase={`/${locale}/invoices`} empty={<EmptyState icon="invoice" title={t.empty[tab]} sub={t.emptySub} />} />
      </Card>
    </>
  );
}
