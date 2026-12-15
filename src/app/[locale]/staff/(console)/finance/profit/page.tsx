import Link from '@/ui/link';
import { fmtDate } from '@/lib/format';
import { getDict } from '@/lib/i18n';
import { pageHref, pageNo, pageSlice, PAGE_SIZE } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { pct, Usd, usd0 } from '@/modules/finance/components';
import { isDay, ksaDay } from '@/modules/finance/fx';
import { dict } from '@/modules/finance/i18n';
import { profitRows, profitTotals } from '@/modules/finance/profit';
import { profitReviews, reviewChanged } from '@/modules/finance/review';
import { ORDER_TYPES } from '@/modules/orders/schema';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Alert, Badge, Card, EmptyState, Frame, Input, LiveFilter, PageHead, SearchInput, Select, Stat, Table } from '@/ui';

/** Saudi midnight at the start of a calendar day. */
const startOf = (day: string) => new Date(`${day}T00:00:00+03:00`);

/** Accountant: net profit per order in dollars (invoices minus recorded costs). */
export default async function FinanceProfitPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ from?: string; to?: string; type?: string; q?: string; review?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['finance']);
  const t = dict(locale);
  const p = t.profit;
  const types = getDict(locale).orders.tabs as Record<string, string>;
  const today = ksaDay();
  const from = sp.from && isDay(sp.from) ? sp.from : `${today.slice(0, 7)}-01`;
  const to = sp.to && isDay(sp.to) ? sp.to : today;
  const type = (ORDER_TYPES as readonly string[]).includes(sp.type ?? '') ? sp.type : undefined;
  const q = searchQ(sp.q);
  const review = sp.review === 'pending' || sp.review === 'done' ? sp.review : undefined;
  const all = await profitRows({ from: startOf(from), to: new Date(startOf(to).getTime() + 86_400_000) }, { type, q });
  const reviews = await profitReviews(all.map((r) => r.orderId));
  const rows = review ? all.filter((r) => reviews.has(r.orderId) === (review === 'done')) : all;
  const sum = profitTotals(rows);
  const base = `/${locale}/staff/finance/profit`;
  const pg = pageSlice(rows, pageNo(sp.page));
  const href = pageHref(base, { q, type, review, from: sp.from && from, to: sp.to && to });

  return (
    <>
      <PageHead label={t.label} title={p.title} sub={p.sub} />
      <Frame cols={4} className="mb-6">
        <Stat compact icon="invoice" label={`${p.kpiRevenue} · USD`} value={<bdi dir="ltr">{usd0(sum.revenueUsd)}</bdi>} sub={String(sum.count)} />
        <Stat compact icon="cash" label={`${p.kpiCost} · USD`} value={<bdi dir="ltr">{usd0(sum.costUsd)}</bdi>} />
        <Stat compact tone="primary" icon="calculator" label={`${p.kpiNet} · USD`} value={<bdi dir="ltr">{usd0(sum.netUsd)}</bdi>} />
        <Stat compact icon="percent" label={p.kpiMargin} value={<bdi dir="ltr">{pct(sum.marginPct)}</bdi>} />
      </Frame>
      {sum.missingRate && <div className="mb-6"><Alert tone="warning">{p.missingRate} <Link href={`/${locale}/staff/finance/rates`} className="underline">{t.nav.rates}</Link></Alert></div>}

      <Card>
        <LiveFilter action={base} className="mb-5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6" clear={{ label: t.clear, className: 'h-10 rounded-xs bg-bg px-4 text-sm text-primary hover:bg-tint' }}>
          <SearchInput q={q} placeholder={p.searchHint} clearLabel={staffDict(locale).search.clear} className="[&>input]:h-10 [&>input]:text-sm sm:col-span-2 lg:col-span-2" />
          <Select name="type" defaultValue={type ?? ''} aria-label={p.type} className="h-10 text-sm">
            <option value="">{p.allTypes}</option>
            {ORDER_TYPES.map((x) => <option key={x} value={x}>{types[x] ?? x}</option>)}
          </Select>
          <Select name="review" defaultValue={review ?? ''} aria-label={p.review} className="h-10 text-sm">
            <option value="">{p.reviewAll}</option>
            <option value="pending">{p.reviewPending}</option>
            <option value="done">{p.reviewDone}</option>
          </Select>
          <Input name="from" type="date" defaultValue={from} aria-label={t.from} title={t.from} dir="ltr" className="h-10 text-sm" />
          <Input name="to" type="date" defaultValue={to} aria-label={t.to} title={t.to} dir="ltr" className="h-10 text-sm" />
        </LiveFilter>
        {!rows.length ? (q ? <EmptyState icon="search" title={staffDict(locale).search.none} /> : <EmptyState icon="calculator" title={p.empty} />) : (
          <Table head={[p.colOrder, p.colCustomer, p.colDate, p.colRevenue, p.colCost, p.colNet, p.colMargin, p.colReview]}>
            {pg.rows.map((r) => {
              const rv = reviews.get(r.orderId);
              return (
              <tr key={r.orderId}>
                <td className="whitespace-nowrap">
                  <Link href={`${base}/${r.orderId}`} className="text-ink hover:text-primary"><bdi dir="ltr">{r.orderNo}</bdi></Link>
                  <span className="block text-xs text-muted">{types[r.type] ?? r.type}</span>
                </td>
                <td className="text-body">{r.customer}<span className="block text-xs text-muted"><bdi dir="ltr">{r.accountCode}</bdi></span></td>
                <td className="whitespace-nowrap text-body">{fmtDate(r.date, locale)}</td>
                <td><Usd amount={r.revenueUsd} /></td>
                <td>{r.hasCosts ? <Usd amount={r.costUsd} /> : <span className="text-muted">—</span>}{r.missingRate && <span className="mt-1 block"><Badge tone="warning">{p.missingRateShort}</Badge></span>}</td>
                <td><Usd amount={r.netUsd} signed /></td>
                <td className="tabular-nums text-body"><bdi dir="ltr">{pct(r.marginPct)}</bdi></td>
                <td className="whitespace-nowrap">
                  {!rv ? <Badge tone="muted">{p.notReviewed}</Badge> : reviewChanged(rv, r.netUsd) ? <Badge tone="warning">{p.reviewChangedShort}</Badge> : <Badge tone="success">{p.reviewed}</Badge>}
                </td>
              </tr>
              );
            })}
            <tr>
              <td className="text-ink" colSpan={3}>{t.total}</td>
              <td><Usd amount={sum.revenueUsd} /></td>
              <td><Usd amount={sum.costUsd} /></td>
              <td><Usd amount={sum.netUsd} signed /></td>
              <td className="tabular-nums text-ink"><bdi dir="ltr">{pct(sum.marginPct)}</bdi></td>
              <td />
            </tr>
          </Table>
        )}
        <div className="-mx-5 -mb-5 mt-5 sm:-mx-6 sm:-mb-6"><Pager d={staffDict(locale)} page={pg.page} total={pg.total} size={PAGE_SIZE} href={href} /></div>
      </Card>
    </>
  );
}
