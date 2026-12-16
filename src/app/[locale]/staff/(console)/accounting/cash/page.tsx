import { RowActions } from '@/ui/table-kit';
import { fill } from '@/lib/i18n';
import { pageHref, pageNo, pageSlice, PAGE_SIZE } from '@/lib/paging';
import { searchQ, searchRows } from '@/lib/search';
import { SyncNotice } from '@/modules/accounting/components';
import { dict } from '@/modules/accounting/i18n';
import { cashBalances } from '@/modules/accounting/reports';
import { accountName, round2 } from '@/modules/accounting/shared';
import { runSync } from '@/modules/accounting/sync';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Badge, ButtonLink, Card, EmptyState, FeatureBlock, Frame, Money, PageHead, SearchBox, Stat, Table } from '@/ui';

export default async function CashPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['finance']);
  const t = dict(locale);
  const sync = await runSync();
  const rows = await cashBalances();
  const base = `/${locale}/staff/accounting`;
  const total = round2(rows.reduce((a, r) => a + r.usd, 0));
  // the search narrows the table; the total above stays the total of every cash and bank account
  const q = searchQ(sp.q);
  const sd = staffDict(locale);
  const pg = pageSlice(searchRows(rows, q, ({ account: a }) => [a.code, a.nameAr, a.nameEn, a.currency, a.country, a.country ? t.country[a.country] : null]), pageNo(sp.page));

  return (
    <>
      <PageHead label={t.label} title={t.cash.title} sub={t.cash.sub}
        action={<ButtonLink href={`${base}/accounts?new=1&type=asset`} variant="outline" icon="plus">{t.cash.addAccount}</ButtonLink>} />
      <SyncNotice sync={sync} t={t} locale={locale} />
      <Frame cols={3} className="mb-6">
        <Stat tone="primary" icon="cash" label={t.cash.totalUsd} value={<Money amount={total} currency="USD" />} />
        <FeatureBlock icon="document" title={t.cash.vouchers} href={`${base}/vouchers`} compact />
        <FeatureBlock icon="route" title={t.cash.transfers} href={`/${locale}/staff/finance/transfers`} compact />
      </Frame>
      <Card pad={false}>
        {rows.length > 0 && <SearchBox action={`${base}/cash`} q={q} placeholder={t.cash.search} clearLabel={sd.search.clear} />}
        {pg.rows.length ? (
          <Table head={[t.col.code, t.col.account, t.accounts.country, t.cash.own, t.cash.usd, '']}>
            {pg.rows.map(({ account: a, own, usd, otherLines }) => (
              <tr key={a.id} className={a.active ? '' : 'text-muted'}>
                <td><bdi dir="ltr">{a.code}</bdi></td>
                <td><span className="flex flex-wrap items-center gap-2 text-ink">{accountName(a, locale)}{!a.active && <Badge>{t.accounts.inactive}</Badge>}</span></td>
                <td>{a.country ? t.country[a.country] ?? a.country : '—'}</td>
                <td>
                  <Money amount={own} currency={a.currency ?? 'USD'} className={own < 0 ? 'text-accent-text' : 'text-ink'} />
                  {otherLines > 0 && <p className="mt-1 text-xs text-muted">{fill(t.cash.otherLines, { n: otherLines })}</p>}
                </td>
                <td><Money amount={usd} currency="USD" className={usd < 0 ? 'text-accent-text' : ''} /></td>
                <td className="w-20"><RowActions locale={locale} view={`${base}/ledger?account=${a.id}`} edit={`${base}/accounts?edit=${a.id}`} /></td>
              </tr>
            ))}
          </Table>
        ) : <div className="p-5 sm:p-6">{rows.length ? <EmptyState icon="search" title={sd.search.none} /> : <EmptyState icon="cash" title={t.cash.empty} />}</div>}
        <Pager d={sd} page={pg.page} total={pg.total} size={PAGE_SIZE} href={pageHref(`${base}/cash`, { q })} />
      </Card>
    </>
  );
}
