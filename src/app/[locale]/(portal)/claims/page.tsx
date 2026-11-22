import { requireCustomer } from '@/modules/auth/session';
import { ClaimList, ClaimRules } from '@/modules/claims/components';
import { dict } from '@/modules/claims/i18n';
import { claimsRepo } from '@/modules/claims/repo';
import { ButtonLink, Card, EmptyState, PageHead, TabLinks } from '@/ui';

const TABS = { open: ['submitted', 'under_review', 'approved'], closed: ['rejected', 'paid'] } as const;
type Tab = keyof typeof TABS;

export default async function ClaimsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = dict(locale);
  const c = await requireCustomer(locale);
  const tab = (Object.keys(TABS) as Tab[]).find((k) => k === sp.tab);
  const [rows, counts] = await Promise.all([claimsRepo.listForCustomer(c.id, tab ? [...TABS[tab]] : undefined), claimsRepo.countsForCustomer(c.id)]);
  const base = `/${locale}/claims`;

  return (
    <>
      <PageHead title={t.title} sub={t.sub} action={<ButtonLink href={`${base}/new`} variant="accent" icon="plus">{t.newClaim}</ButtonLink>} />
      <div className="flex flex-col gap-4">
        <TabLinks tabs={[
          { href: base, label: t.tabs.all, active: !tab, count: counts.all },
          { href: `${base}?tab=open`, label: t.tabs.open, active: tab === 'open', count: counts.open },
          { href: `${base}?tab=closed`, label: t.tabs.closed, active: tab === 'closed', count: counts.closed },
        ]} />
        <Card>
          {rows.length
            ? <ClaimList rows={rows} t={t} locale={locale} base={base} />
            : <EmptyState icon="warning" title={t.empty} sub={t.emptySub} />}
        </Card>
        <ClaimRules t={t} />
      </div>
    </>
  );
}
