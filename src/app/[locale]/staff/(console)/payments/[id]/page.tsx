import { notFound } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { ReviewForm } from '@/modules/billing/forms';
import { dict } from '@/modules/billing/i18n';
import { isReceiptMethod } from '@/modules/billing/kinds';
import { billingRepo } from '@/modules/billing/repo';
import { isUuid } from '@/modules/staff-entry/access';
import { requireStaff } from '@/modules/staff/session';
import { Card, Icon, InfoGrid, Money, PageHead, StatusBadge } from '@/ui';
import Link from '@/ui/link';

/** One payment: what was paid on which invoice, the receipt, and the review of a transfer the customer uploaded. */
export default async function StaffPaymentPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  await requireStaff(locale, ['finance']);
  const r = isUuid(id) ? await billingRepo.paymentDetail(id) : null;
  if (!r) notFound();
  const t = dict(locale);
  const p = r.payment;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col">
      <PageHead title={t.staff.payDetail} back={{ href: `/${locale}/staff/payments`, label: t.staff.payments }}
        action={<StatusBadge status={p.status === 'rejected' ? 'failed' : p.status} label={t.payStatus[p.status] ?? p.status} />} />
      <div className="flex flex-col gap-5">
        <Card label={r.accountCode} title={r.companyName || r.customerName} action={<Money amount={p.amount} currency={p.currency} className="text-2xl text-ink" />}>
          <InfoGrid items={[
            { label: t.col.invoice, value: <Link href={`/${locale}/staff/invoices/${p.invoiceId}`} className="text-primary hover:underline"><bdi dir="ltr">{r.invoiceNo}</bdi></Link> },
            { label: t.col.order, value: <Link href={`/${locale}/staff/orders/${r.orderId}`} className="text-primary hover:underline"><bdi dir="ltr">{r.orderNo}</bdi></Link> },
            { label: t.staff.invoiceBalance, value: <Money amount={Math.max(0, Number(r.invoiceTotal) - Number(r.invoicePaid))} currency={p.currency} /> },
            { label: t.col.method, value: t.method[p.method] ?? p.method },
            { label: t.col.date, value: fmtDate(p.paidAt ?? p.createdAt, locale) },
            ...(r.staffName ? [{ label: t.staff.by, value: r.staffName }] : []),
            ...(p.reviewNote ? [{ label: t.col.note, value: p.reviewNote }] : []),
          ]} />
          {p.receiptFileId && (
            <a href={`/api/files/${p.receiptFileId}`} target="_blank" rel="noopener" className="mt-5 flex w-fit max-w-full items-center gap-2 rounded-xs bg-bg px-3 py-2.5 text-sm text-primary hover:bg-tint">
              <Icon name={r.receiptMime?.startsWith('image/') ? 'eye' : 'document'} size={18} />
              {t.staff.viewReceipt} <bdi className="truncate text-xs text-muted">{r.receiptName}</bdi>
              <Icon name="external-link" size={14} />
            </a>
          )}
        </Card>
        {p.status === 'pending' && isReceiptMethod(p.method) && <Card title={t.staff.review}><ReviewForm locale={locale} paymentId={p.id} amount={p.amount} /></Card>}
      </div>
    </div>
  );
}
