import Link from '@/ui/link';
import { notFound } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { fill, getDict } from '@/lib/i18n';
import { pct, Usd, usd0 } from '@/modules/finance/components';
import { ProfitReviewForm, UndoProfitReviewForm } from '@/modules/finance/forms';
import { dict } from '@/modules/finance/i18n';
import { orderProfit } from '@/modules/finance/profit';
import { profitReview, reviewChanged } from '@/modules/finance/review';
import { requireStaff } from '@/modules/staff/session';
import { Alert, Badge, ButtonLink, Card, EmptyState, Frame, InfoGrid, Money, PageHead, Stat, Table } from '@/ui';

/** Accountant: how the profit of one order is made up. */
export default async function FinanceOrderProfitPage({ params }: { params: Promise<{ locale: string; orderId: string }> }) {
  const { locale, orderId } = await params;
  await requireStaff(locale, ['finance']);
  const t = dict(locale);
  const p = t.profit;
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) notFound();
  const [r, review] = await Promise.all([orderProfit(orderId), profitReview(orderId)]);
  if (!r) notFound();
  const changed = !!review && reviewChanged(review, r.netUsd);
  const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const types = getDict(locale).orders.tabs as Record<string, string>;

  return (
    <>
      <PageHead label={p.detail} title={r.orderNo} back={{ href: `/${locale}/staff/finance/profit`, label: p.title }}
        sub={<>{r.customer} · <bdi dir="ltr">{r.accountCode}</bdi> · {types[r.type] ?? r.type}{r.date ? <> · {fmtDate(r.date, locale)}</> : null}</>}
        action={<ButtonLink href={`/${locale}/staff/orders/${r.orderId}`} variant="outline" icon="arrow-up-left">{p.openOrder}</ButtonLink>} />
      <Frame cols={4} className="mb-6">
        <Stat compact icon="invoice" label={`${p.kpiRevenue} · USD`} value={<bdi dir="ltr">{usd0(r.revenueUsd)}</bdi>} />
        <Stat compact icon="cash" label={`${p.kpiCost} · USD`} value={<bdi dir="ltr">{usd0(r.costUsd)}</bdi>} />
        <Stat compact tone="primary" icon="calculator" label={`${p.kpiNet} · USD`} value={<bdi dir="ltr">{usd0(r.netUsd)}</bdi>} />
        <Stat compact icon="percent" label={p.kpiMargin} value={<bdi dir="ltr">{pct(r.marginPct)}</bdi>} />
      </Frame>
      {r.missingRate && <div className="mb-6"><Alert tone="warning">{p.missingRate} <Link href={`/${locale}/staff/finance/rates`} className="underline">{t.nav.rates}</Link></Alert></div>}

      <Card title={p.review} className="mb-6" action={<Badge tone={!review ? 'muted' : changed ? 'warning' : 'success'}>{!review ? p.notReviewed : changed ? p.reviewChangedShort : p.reviewed}</Badge>}>
        {!review ? (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-body">{p.reviewSub}</p>
            <ProfitReviewForm locale={locale} orderId={r.orderId} />
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            {changed && <Alert tone="warning">{fill(p.reviewChanged, { was: money(review.netUsd), now: money(r.netUsd) })}</Alert>}
            <InfoGrid cols={4} items={[
              { label: p.reviewedBy, value: review.reviewer ?? '—' },
              { label: p.reviewedAt, value: fmtDate(review.reviewedAt, locale, true) },
              { label: p.reviewedNet, value: <Usd amount={review.netUsd} signed /> },
              { label: p.reviewNote, value: review.note ? <span className="whitespace-pre-line">{review.note}</span> : '—' },
            ]} />
            {/* keyed by the review time so the form starts clean after each save */}
            {changed && <ProfitReviewForm key={review.reviewedAt.toISOString()} locale={locale} orderId={r.orderId} again />}
            <UndoProfitReviewForm locale={locale} orderId={r.orderId} />
          </div>
        )}
      </Card>

      <Card title={p.invoices} pad={false} className="mb-6">
        {!r.invoices.length ? <div className="p-5 pt-0 sm:p-6 sm:pt-0"><EmptyState icon="invoice" title={t.none} /></div> : (
          <Table head={[p.colInvoice, p.colIssued, t.amount, t.rate, t.valueUsd]}>
            {r.invoices.map((i) => (
              <tr key={i.id}>
                <td className="whitespace-nowrap"><Link href={`/${locale}/staff/invoices/${i.id}`} className="text-ink hover:text-primary"><bdi dir="ltr">{i.invoiceNo}</bdi></Link></td>
                <td className="whitespace-nowrap text-body">{fmtDate(i.issuedAt, locale)}</td>
                <td><Money amount={i.total} currency={i.currency} className="text-body" /></td>
                <td className="tabular-nums text-body"><bdi dir="ltr">{i.rate ?? '—'}</bdi></td>
                <td>{i.usd === null ? <span className="text-accent-text">{p.missingRateShort}</span> : <Usd amount={i.usd} />}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      <Card title={p.costs} pad={false}>
        {!r.costLines.length ? <div className="p-5 pt-0 sm:p-6 sm:pt-0"><EmptyState icon="cash" title={p.noCosts} /></div> : (
          <Table head={[p.colItem, t.costs.colType, t.day, t.valueUsd]}>
            {r.costLines.map((l, i) => (
              <tr key={i}>
                <td>
                  <span className="text-ink">{p[l.source]}</span>
                  <span className="block text-xs text-muted">
                    {l.entryId ? <Link href={`/${locale}/staff/finance/entries/${l.entryId}`} className="hover:text-primary"><bdi dir="ltr">{l.label}</bdi></Link> : <bdi dir="ltr">{l.label}</bdi>}
                    {l.share !== undefined && <> · <bdi dir="ltr">{(l.share * 100).toLocaleString('en-US', { maximumFractionDigits: 1 })}%</bdi></>}
                  </span>
                </td>
                <td className="text-body">{l.costType ? (t.costType[l.costType] ?? l.costType) : '—'}</td>
                <td className="whitespace-nowrap text-body">{l.day ? fmtDate(l.day, locale) : '—'}</td>
                <td>{l.usd === null ? <span className="text-accent-text">{p.missingRateShort}</span> : <Usd amount={l.usd} />}</td>
              </tr>
            ))}
            <tr><td className="text-ink" colSpan={3}>{t.total}</td><td><Usd amount={r.costUsd} /></td></tr>
          </Table>
        )}
      </Card>
    </>
  );
}
