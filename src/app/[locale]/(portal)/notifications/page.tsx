import { fill } from '@/lib/i18n';
import { requireCustomer } from '@/modules/auth/session';
import { markAllReadAction } from '@/modules/notify/actions';
import { NotificationItem } from '@/modules/notify/components';
import { dict } from '@/modules/notify/i18n';
import { notifyRepo } from '@/modules/notify/repo';
import { Button, ButtonLink, Card, EmptyState, PageHead, TabLinks } from '@/ui';

const PER_PAGE = 30;

export default async function NotificationsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ tab?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = dict(locale);
  const c = await requireCustomer(locale);
  const unread = sp.tab === 'unread';
  const page = Math.max(1, Math.min(1000, Number(sp.page) || 1));
  const [rows, counts] = await Promise.all([
    notifyRepo.list(c.id, { unread, limit: PER_PAGE + 1, offset: (page - 1) * PER_PAGE }),
    notifyRepo.counts(c.id),
  ]);
  const more = rows.length > PER_PAGE;
  const base = `/${locale}/notifications`;
  const href = (p: { tab?: string; page?: number }) => {
    const q = new URLSearchParams();
    if (p.tab) q.set('tab', p.tab);
    if (p.page && p.page > 1) q.set('page', String(p.page));
    const s = q.toString();
    return s ? `${base}?${s}` : base;
  };
  const tab = unread ? 'unread' : undefined;

  return (
    <>
      <PageHead title={t.title} sub={t.sub}
        action={counts.unread > 0 ? (
          <form action={markAllReadAction}>
            <input type="hidden" name="locale" value={locale} />
            <Button variant="outline" size="sm" icon="check">{t.markAll}</Button>
          </form>
        ) : <span className="text-sm text-muted">{t.allRead}</span>} />
      <div className="mb-4">
        <TabLinks tabs={[
          { href: href({}), label: t.tabAll, active: !unread, count: counts.all },
          { href: href({ tab: 'unread' }), label: t.tabUnread, active: unread, count: counts.unread },
        ]} />
      </div>
      <Card pad={false} className="overflow-hidden">
        {rows.length ? (
          <ul className="divide-y divide-line">
            {rows.slice(0, PER_PAGE).map((n) => <NotificationItem key={n.id} n={n} locale={locale} unreadLabel={t.unread} />)}
          </ul>
        ) : (
          <div className="p-5 sm:p-6"><EmptyState icon="bell" title={unread ? t.emptyUnread : t.empty} sub={unread ? undefined : t.emptySub} /></div>
        )}
      </Card>
      {(page > 1 || more) && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-muted">{fill(t.page, { n: page })}</span>
          <div className="flex gap-2">
            {page > 1 && <ButtonLink href={href({ tab, page: page - 1 })} variant="white" size="sm" icon="arrow-right">{t.newer}</ButtonLink>}
            {more && <ButtonLink href={href({ tab, page: page + 1 })} variant="white" size="sm" icon="arrow-left">{t.older}</ButtonLink>}
          </div>
        </div>
      )}
    </>
  );
}
