import { requireCustomer } from '@/modules/auth/session';
import { TicketList } from '@/modules/support/components';
import { dict } from '@/modules/support/i18n';
import { supportRepo } from '@/modules/support/repo';
import { ButtonLink, Card, EmptyState, PageHead, TabLinks } from '@/ui';

const TABS = { open: ['open'], answered: ['answered'], closed: ['resolved', 'closed'] } as const;
type Tab = keyof typeof TABS;

export default async function SupportPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = dict(locale);
  const c = await requireCustomer(locale);
  const tab = (Object.keys(TABS) as Tab[]).find((k) => k === sp.tab);
  const [rows, counts] = await Promise.all([supportRepo.listForCustomer(c.id, tab ? [...TABS[tab]] : undefined), supportRepo.countsForCustomer(c.id)]);
  const base = `/${locale}/support`;
  const newHref = `${base}/new`;

  return (
    <>
      <PageHead title={t.title} sub={t.sub} action={<ButtonLink href={newHref} variant="accent" icon="plus">{t.newTicket}</ButtonLink>} />
      <div className="mb-4">
        <TabLinks tabs={[
          { href: base, label: t.tabs.all, active: !tab, count: counts.all },
          { href: `${base}?tab=open`, label: t.tabs.open, active: tab === 'open', count: counts.open },
          { href: `${base}?tab=answered`, label: t.tabs.answered, active: tab === 'answered', count: counts.answered },
          { href: `${base}?tab=closed`, label: t.tabs.closed, active: tab === 'closed', count: counts.closed },
        ]} />
      </div>
      <Card>
        <TicketList rows={rows} t={t} locale={locale}
          empty={<EmptyState icon="chat" title={t.empty} sub={t.emptySub} action={<ButtonLink href={newHref} variant="primary" size="sm" icon="plus">{t.newTicket}</ButtonLink>} />} />
      </Card>
    </>
  );
}
