import { redirect } from 'next/navigation';
import { fill } from '@/lib/i18n';
import { lastPage, PAGE_SIZE, pageHref, pageNo } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { requireCustomer } from '@/modules/auth/session';
import { InvoicesTable } from '@/modules/billing/components';
import { dict } from '@/modules/billing/i18n';
import { billingRepo, type InvoiceTab } from '@/modules/billing/repo';
import { dict as staffDict } from '@/modules/staff/i18n';
import { Pager } from '@/modules/staff/ui';
import { Card, EmptyState, Frame, Money, PageHead, SearchBox, Stat, TabLinks } from '@/ui';

const TABS: InvoiceTab[] = ['unpaid', 'paid', 'all'];

export default async function InvoicesPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ tab?: string; page?: string; q?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = dict(locale);
  const c = await requireCustomer(locale);
  const tab: InvoiceTab = TABS.includes(sp.tab as InvoiceTab) ? (sp.tab as InvoiceTab) : 'unpaid';
  const page = pageNo(sp.page);
  const q = searchQ(sp.q);
  const sd = staffDict(locale);
  const [{ rows, total }, k] = await Promise.all([billingRepo.listForCustomer(c.id, tab, page, PAGE_SIZE, q), billingRepo.customerKpis(c.id)]);
  const href = pageHref(`/${locale}/invoices`, { tab, q });
  // a page past the end goes to the last page
  if (!rows.length && total > 0 && page > 1) redirect(href(lastPage(total)));

  const main = k.byCurrency.find((x) => Number(x.due) > 0)?.currency ?? k.byCurrency[0]?.currency ?? 'USD';
  const due = k.byCurrency.find((x) => x.currency === main);
  const otherDue = k.byCurrency.filter((x) => x.currency !== main && Number(x.due) > 0);
  const paidMain = k.paidYear.find((x) => x.currency === main)?.paid ?? '0';
  const open = k.byCurrency.reduce((a, x) => a + x.open, 0);
  const overdue = k.byCurrency.reduce((a, x) => a + x.overdue, 0);

  return (
    <>
      <PageHead title={t.title} />
      <Frame cols={3} className="mb-6">
        <Stat tone="primary" icon="invoice" label={t.kpi.due} value={<Money amount={due?.due ?? 0} currency={main} className="text-[32px]" />}
          sub={otherDue.length ? otherDue.map((x) => `${Number(x.due).toFixed(2)} ${x.currency}`).join(' · ') : t.kpi.dueSub} />
        <Stat icon="cash" label={t.kpi.paidYear} value={<Money amount={paidMain} currency={main} className="text-[32px]" />} />
        <Stat tone={overdue > 0 ? 'accent' : 'plain'} icon="clock" label={t.kpi.unpaid} value={open} sub={overdue ? fill(t.kpi.overdueSub, { n: overdue }) : t.kpi.noneOverdue} href={`/${locale}/invoices?tab=unpaid`} />
      </Frame>
      <div className="mb-4">
        <TabLinks tabs={TABS.map((x) => ({ href: `/${locale}/invoices?tab=${x}`, label: t.tabs[x], active: x === tab, count: x === 'unpaid' ? open : undefined }))} />
      </div>
      <Card>
        {(total > 0 || q) && <SearchBox action={`/${locale}/invoices`} q={q} placeholder={t.search} clearLabel={sd.search.clear} keep={{ tab }} className="mb-5" />}
        <InvoicesTable rows={rows} t={t} locale={locale} hrefBase={`/${locale}/invoices`}
          empty={q ? <EmptyState icon="search" title={sd.search.none} sub={sd.search.noneSub} /> : <EmptyState icon="invoice" title={t.empty[tab]} sub={t.emptySub} />} />
        <div className="-mx-5 mt-5 -mb-5 sm:-mx-6 sm:-mb-6"><Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={href} /></div>
      </Card>
    </>
  );
}
