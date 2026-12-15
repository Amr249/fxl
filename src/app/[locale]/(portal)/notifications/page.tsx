import { redirect } from 'next/navigation';
import { lastPage, PAGE_SIZE, pageNo, pageSlice } from '@/lib/paging';
import { ActionForm } from '@/ui/toast';
import { matches, searchQ } from '@/lib/search';
import { requireCustomer } from '@/modules/auth/session';
import { markAllReadAction } from '@/modules/notify/actions';
import { NotificationItem } from '@/modules/notify/components';
import { dict } from '@/modules/notify/i18n';
import { loadNotifyCtx } from '@/modules/notify/overrides';
import { notifyRepo } from '@/modules/notify/repo';
import { describe } from '@/modules/notify/templates';
import { dict as staffDict } from '@/modules/staff/i18n';
import { Pager } from '@/modules/staff/ui';
import { Button, Card, EmptyState, PageHead, SearchBox, TabLinks } from '@/ui';

export default async function NotificationsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; tab?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = dict(locale);
  const c = await requireCustomer(locale);
  const unread = sp.tab === 'unread';
  const page = pageNo(sp.page);
  const q = searchQ(sp.q);
  const sd = staffDict(locale);
  const [list, counts] = await Promise.all([
    notifyRepo.list(c.id, q ? { unread, limit: 1000, offset: 0 } : { unread, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
    notifyRepo.counts(c.id),
  ]);
  // the sentences are written when shown, not stored, so a search reads the customer's latest 1000 and compares what they see
  const ctx = q ? await loadNotifyCtx() : undefined;
  const hits = q ? pageSlice(list.filter((n) => { const d = describe(n.type, n.payload, locale, ctx); return matches(q, d.title, d.parts.map((x) => (typeof x === 'string' ? x : x.c)).join('')); }), page) : null;
  const rows = hits?.rows ?? list;
  const total = hits?.total ?? (unread ? counts.unread : counts.all);
  const base = `/${locale}/notifications`;
  const href = (p: { tab?: string; page?: number }) => {
    const u = new URLSearchParams();
    if (p.tab) u.set('tab', p.tab);
    if (q) u.set('q', q);
    if (p.page && p.page > 1) u.set('page', String(p.page));
    const s = u.toString();
    return s ? `${base}?${s}` : base;
  };
  const tab = unread ? 'unread' : undefined;
  // a page past the end (notifications were read, or a typed number) goes to the last page
  if (!rows.length && total > 0 && page > 1) redirect(href({ tab, page: lastPage(total) }));

  return (
    <>
      <PageHead title={t.title}
        action={counts.unread > 0 ? (
          <ActionForm action={markAllReadAction}>
            <input type="hidden" name="locale" value={locale} />
            <Button variant="outline" size="sm" icon="check">{t.markAll}</Button>
          </ActionForm>
        ) : <span className="text-sm text-muted">{t.allRead}</span>} />
      <div className="mb-4">
        <TabLinks tabs={[
          { href: href({}), label: t.tabAll, active: !unread, count: counts.all },
          { href: href({ tab: 'unread' }), label: t.tabUnread, active: unread, count: counts.unread },
        ]} />
      </div>
      <Card pad={false} className="overflow-hidden">
        {(counts.all > 0) && <SearchBox action={base} q={q} placeholder={t.find} clearLabel={sd.search.clear} keep={{ tab }} />}
        {rows.length ? (
          <ul className="divide-y divide-line">
            {rows.map((n) => <NotificationItem key={n.id} n={n} locale={locale} unreadLabel={t.unread} />)}
          </ul>
        ) : (
          <div className="p-5 sm:p-6"><EmptyState icon={q ? 'search' : 'bell'} title={q ? sd.search.none : unread ? t.emptyUnread : t.empty} sub={q || unread ? undefined : t.emptySub} /></div>
        )}
        <Pager d={sd} page={hits?.page ?? page} total={total} size={PAGE_SIZE} href={(p) => href({ tab, page: p })} />
      </Card>
    </>
  );
}
