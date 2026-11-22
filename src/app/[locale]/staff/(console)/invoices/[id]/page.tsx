import { notFound } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { getDict } from '@/lib/i18n';
import { balanceOf, isOverdue, LinesTable, PaymentsList, Totals } from '@/modules/billing/components';
import { RecordPaymentForm, ReviewForm, VoidForm, WaybillForm } from '@/modules/billing/forms';
import { dict } from '@/modules/billing/i18n';
import { billingRepo } from '@/modules/billing/repo';
import { waybillFor } from '@/modules/billing/waybill';
import { requireStaff } from '@/modules/staff/session';
import { Badge, ButtonLink, Card, InfoGrid, Money, PageHead, StatusBadge } from '@/ui';

export default async function StaffInvoicePage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  await requireStaff(locale, ['finance', 'ops']);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t = dict(locale);
  const d = await billingRepo.detail(id);
  if (!d) notFound();
  const inv = d.invoice, c = d.customer;
  const wb = await waybillFor(inv, locale);
  const payable = inv.status === 'unpaid' || inv.status === 'partially_paid';
  const pending = d.payments.filter((p) => p.payment.method === 'bank_transfer' && p.payment.status === 'pending');
  const voidable = inv.status === 'unpaid' && Number(inv.amountPaid) === 0 && !pending.length;

  return (
    <>
      <PageHead
        back={{ href: `/${locale}/staff/invoices`, label: t.staff.title }}
        label={t.staff.detail}
        title={inv.invoiceNo}
        sub={<span className="flex flex-wrap items-center gap-2"><StatusBadge status={inv.status} label={t.status[inv.status] ?? inv.status} />{isOverdue(inv) && <Badge tone="accent">{t.overdue}</Badge>}</span>}
        action={<ButtonLink href={`/${locale}/invoices/${inv.id}/print`} target="_blank" variant="white" size="sm" icon="download">{t.staff.openCustomerView}</ButtonLink>}
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_400px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <InfoGrid cols={3} items={[
              { label: t.col.customer, value: <span className="flex flex-col"><span>{c.companyName || c.fullName}</span><bdi dir="ltr" className="text-xs text-muted">{c.accountCode} · {c.country}</bdi></span> },
              { label: t.order, value: <bdi dir="ltr">{d.orderNo}</bdi> },
              { label: t.staff.orderStatus, value: (getDict(locale).orders.status as Record<string, string>)[d.orderStatus] ?? d.orderStatus },
              { label: t.col.issued, value: fmtDate(inv.issuedAt, locale) },
              { label: t.col.due, value: fmtDate(inv.dueDate, locale) },
              { label: t.col.total, value: <Money amount={inv.total} currency={inv.currency} /> },
            ]} />
            <h2 className="mt-8 mb-3 text-xl text-ink">{t.lines}</h2>
            <LinesTable lines={d.lines} currency={inv.currency} t={t} locale={locale} />
            <div className="mt-6 flex justify-end"><div className="w-full max-w-sm"><Totals inv={inv} t={t} /></div></div>
            {inv.notes && <p className="mt-6 whitespace-pre-line rounded-xs bg-bg p-4 text-sm leading-relaxed text-body">{inv.notes}</p>}
          </Card>
          <Card label={t.wb.title} title={t.wb.edit}>
            <p className="mb-6 text-sm leading-relaxed text-body">{t.wb.editSub}</p>
            <WaybillForm locale={locale} invoiceId={inv.id} auto={wb.auto} overrides={wb.overrides} />
          </Card>
          <Card title={t.payments}><PaymentsList items={d.payments} t={t} locale={locale} /></Card>
        </div>
        <div className="flex flex-col gap-6">
          {pending.map((p) => (
            <Card key={p.payment.id} label={t.staff.paymentsTitle} title={<Money amount={p.payment.amount} currency={p.payment.currency} />}>
              <p className="mb-3 text-sm text-body">{t.staff.transferDate}: {fmtDate(p.payment.paidAt, locale)}</p>
              {p.payment.receiptFileId && <a href={`/api/files/${p.payment.receiptFileId}`} target="_blank" rel="noopener" className="mb-4 inline-block text-sm text-primary hover:underline">{t.staff.viewReceipt}</a>}
              <ReviewForm locale={locale} paymentId={p.payment.id} amount={p.payment.amount} />
            </Card>
          ))}
          {payable && (
            <Card label={t.staff.recordLabel} title={<Money amount={balanceOf(inv)} currency={inv.currency} />}>
              <p className="mb-4 text-sm leading-relaxed text-body">{t.staff.recordSub}</p>
              <RecordPaymentForm locale={locale} invoiceId={inv.id} orderId={inv.orderId} balance={balanceOf(inv)} />
            </Card>
          )}
          {voidable && (
            <Card title={t.staff.voidTitle}>
              <p className="mb-4 text-sm leading-relaxed text-body">{t.staff.voidSub}</p>
              <VoidForm locale={locale} invoiceId={inv.id} />
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
