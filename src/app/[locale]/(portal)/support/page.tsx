import { redirect } from 'next/navigation';
import { lastPage, PAGE_SIZE, pageHref, pageNo } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { requireCustomer } from '@/modules/auth/session';
import { dict as staffDict } from '@/modules/staff/i18n';
import { Pager } from '@/modules/staff/ui';
import { TicketList } from '@/modules/support/components';
import { dict } from '@/modules/support/i18n';
import { supportRepo } from '@/modules/support/repo';
import { ButtonLink, Card, EmptyState, PageHead, SearchBox, TabLinks } from '@/ui';

const TABS = { open: ['open'], answered: ['answered'], closed: ['resolved', 'closed'] } as const;
type Tab = keyof typeof TABS;

export default async function SupportPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; tab?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = dict(locale);
  const c = await requireCustomer(locale);
  const tab = (Object.keys(TABS) as Tab[]).find((k) => k === sp.tab);
  const page = pageNo(sp.page);
  const q = searchQ(sp.q);
  const sd = staffDict(locale);
  const [{ rows, total }, counts] = await Promise.all([supportRepo.listForCustomer(c.id, tab ? [...TABS[tab]] : undefined, page, PAGE_SIZE, q), supportRepo.countsForCustomer(c.id)]);
  const base = `/${locale}/support`;
  const href = pageHref(base, { tab, q });
  // a page past the end goes to the last page
  if (!rows.length && total > 0 && page > 1) redirect(href(lastPage(total)));
  const newHref = `${base}/new`;

  return (
    <>
      <PageHead title={t.title} action={<ButtonLink href={newHref} variant="accent" icon="plus">{t.newTicket}</ButtonLink>} />
      <div className="mb-4">
        <TabLinks tabs={[
          { href: base, label: t.tabs.all, active: !tab, count: counts.all },
          { href: `${base}?tab=open`, label: t.tabs.open, active: tab === 'open', count: counts.open },
          { href: `${base}?tab=answered`, label: t.tabs.answered, active: tab === 'answered', count: counts.answered },
          { href: `${base}?tab=closed`, label: t.tabs.closed, active: tab === 'closed', count: counts.closed },
        ]} />
      </div>
      <Card>
        {(total > 0 || q) && <SearchBox action={base} q={q} placeholder={t.staff.searchMine} clearLabel={sd.search.clear} keep={{ tab }} className="mb-5" />}
        <TicketList rows={rows} t={t} locale={locale}
          empty={q ? <EmptyState icon="search" title={sd.search.none} /> : <EmptyState icon="chat" title={t.empty} sub={t.emptySub} action={<ButtonLink href={newHref} variant="primary" size="sm" icon="plus">{t.newTicket}</ButtonLink>} />} />
        {total > PAGE_SIZE && <div className="-mx-5 mt-4 -mb-5 sm:-mx-6 sm:-mb-6"><Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={href} /></div>}
      </Card>
    </>
  );
}
