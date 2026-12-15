import { redirect } from 'next/navigation';
import { fill } from '@/lib/i18n';
import { lastPage, pageHref, pageNo, PAGE_SIZE } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { fmtDate } from '@/lib/format';
import { ksaDay } from '@/modules/finance/fx';
import { RateForm } from '@/modules/finance/forms';
import { dict } from '@/modules/finance/i18n';
import { financeRepo } from '@/modules/finance/repo';
import { latestRates, RATE_CURRENCIES } from '@/modules/finance/service';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Card, EmptyState, Frame, PageHead, SearchBox, Stat, Table } from '@/ui';

const num = (n: number, digits = 6) => n.toLocaleString('en-US', { maximumFractionDigits: digits });

/** Accountant: the rate of the day per currency (dollars for one unit). */
export default async function FinanceRatesPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const page = pageNo(sp.page);
  const q = searchQ(sp.q);
  const sd = staffDict(locale);
  await requireStaff(locale, ['finance']);
  const t = dict(locale);
  const today = ksaDay();
  const [latest, { rows, total }] = await Promise.all([latestRates(today), financeRepo.ratesPage(page, PAGE_SIZE, q)]);
  const base = `/${locale}/staff/finance/rates`;
  const href = pageHref(base, { q });
  if (!rows.length && total > 0 && page > 1) redirect(href(lastPage(total)));

  return (
    <>
      <PageHead label={t.label} title={t.rates.title} sub={t.rates.sub} />
      <Frame cols={3} className="mb-6">
        {RATE_CURRENCIES.map((c) => {
          const r = latest[c];
          return (
            <Stat key={c} icon="cash" tone={r ? 'plain' : 'accent'} label={`${t.rates.latest} · ${c}`}
              value={r ? <bdi dir="ltr">{num(r.rate)}</bdi> : '—'}
              sub={r ? `${fill(t.rates.inverse, { n: num(1 / r.rate, 4), c })} · ${fill(t.rates.since, { d: fmtDate(r.day, locale) })}` : t.rates.noRate} />
          );
        })}
      </Frame>

      <Card title={t.rates.setTitle} className="mb-6">
        <RateForm locale={locale} today={today} currencies={[...RATE_CURRENCIES]} />
      </Card>

      <Card title={t.rates.history} pad={false}>
        {(rows.length > 0 || q) && <SearchBox action={base} q={q} placeholder={t.rates.search} clearLabel={sd.search.clear} className="border-y border-line p-5 sm:p-6" />}
        {!rows.length ? <div className={q ? 'p-5 sm:p-6' : 'p-5 pt-0 sm:p-6 sm:pt-0'}>{q ? <EmptyState icon="search" title={sd.search.none} /> : <EmptyState icon="cash" title={t.rates.empty} />}</div> : (
          <Table head={[t.rates.colDay, t.rates.colCurrency, t.rates.colRate, t.rates.colInverse, t.rates.colBy]}>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap text-ink">{fmtDate(r.day, locale)}</td>
                <td><bdi dir="ltr">{r.currency}</bdi></td>
                <td className="tabular-nums text-ink"><bdi dir="ltr">{num(Number(r.rateUsd), 8)}</bdi></td>
                <td className="tabular-nums text-body"><bdi dir="ltr">{Number(r.rateUsd) > 0 ? num(1 / Number(r.rateUsd), 4) : '—'}</bdi></td>
                <td className="text-body">{r.by ?? '—'}</td>
              </tr>
            ))}
          </Table>
        )}
        <Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={href} />
      </Card>
    </>
  );
}
