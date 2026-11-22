import Link from 'next/link';
import { fmtDate } from '@/lib/format';
import { ReviewForm } from '@/modules/billing/forms';
import { dict } from '@/modules/billing/i18n';
import { billingRepo } from '@/modules/billing/repo';
import { requireStaff } from '@/modules/staff/session';
import { Card, EmptyState, Icon, InfoGrid, Money, PageHead, StatusBadge, Table } from '@/ui';

export default async function StaffPaymentsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requireStaff(locale, ['finance', 'ops']);
  const t = dict(locale);
  const [queue, recent] = await Promise.all([billingRepo.transferQueue('pending'), billingRepo.transferQueue('reviewed')]);

  return (
    <>
      <PageHead label={t.staff.paymentsLabel} title={t.staff.paymentsTitle} sub={t.staff.paymentsSub} />
      <div className="flex flex-col gap-4">
        {!queue.length && <Card><EmptyState icon="cash" title={t.staff.queueEmpty} /></Card>}
        {queue.map((r) => {
          const balance = Math.max(0, Number(r.invoiceTotal) - Number(r.invoicePaid));
          return (
            <Card key={r.payment.id}>
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_420px]">
                <div className="flex flex-col gap-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-col gap-1">
                      <p className="text-lg text-ink">{r.companyName || r.customerName}</p>
                      <p className="text-xs text-muted"><bdi dir="ltr">{r.accountCode}</bdi> · {r.country}</p>
                    </div>
                    <Money amount={r.payment.amount} currency={r.payment.currency} className="text-2xl text-ink" />
                  </div>
                  <InfoGrid cols={4} items={[
                    { label: t.col.invoice, value: <Link href={`/${locale}/staff/invoices/${r.payment.invoiceId}`} className="text-primary hover:underline"><bdi dir="ltr">{r.invoiceNo}</bdi></Link> },
                    { label: t.col.order, value: <bdi dir="ltr">{r.orderNo}</bdi> },
                    { label: t.staff.transferDate, value: fmtDate(r.payment.paidAt, locale) },
                    { label: t.staff.invoiceBalance, value: <Money amount={balance} currency={r.payment.currency} /> },
                  ]} />
                  <p className="text-xs text-muted">{t.staff.submitted}: {fmtDate(r.payment.createdAt, locale, true)}</p>
                  {r.payment.receiptFileId ? (
                    <a href={`/api/files/${r.payment.receiptFileId}`} target="_blank" rel="noopener" className="flex w-fit items-center gap-2 rounded-xs bg-bg px-3 py-2.5 text-sm text-primary hover:bg-tint">
                      <Icon name={r.receiptMime?.startsWith('image/') ? 'eye' : 'document'} size={18} />
                      {t.staff.viewReceipt} <bdi className="text-xs text-muted">{r.receiptName}</bdi>
                      <Icon name="external-link" size={14} />
                    </a>
                  ) : <p className="text-sm text-accent-text">—</p>}
                </div>
                <div className="rounded-xs bg-bg p-4">
                  <ReviewForm locale={locale} paymentId={r.payment.id} amount={r.payment.amount} />
                </div>
              </div>
            </Card>
          );
        })}

        {!!recent.length && (
          <Card title={t.staff.recent}>
            <Table head={[t.col.customer, t.col.invoice, t.col.amount, t.staff.transferDate, t.col.status, t.col.note]}>
              {recent.map((r) => (
                <tr key={r.payment.id}>
                  <td className="text-ink">{r.companyName || r.customerName}</td>
                  <td><Link href={`/${locale}/staff/invoices/${r.payment.invoiceId}`} className="text-primary hover:underline"><bdi dir="ltr">{r.invoiceNo}</bdi></Link></td>
                  <td><Money amount={r.payment.amount} currency={r.payment.currency} /></td>
                  <td className="whitespace-nowrap text-body">{fmtDate(r.payment.paidAt, locale)}</td>
                  <td><StatusBadge status={r.payment.status === 'rejected' ? 'failed' : r.payment.status} label={t.payStatus[r.payment.status] ?? r.payment.status} /></td>
                  <td className="max-w-64 text-xs text-body">{r.payment.reviewNote ?? '—'}</td>
                </tr>
              ))}
            </Table>
          </Card>
        )}
      </div>
    </>
  );
}
