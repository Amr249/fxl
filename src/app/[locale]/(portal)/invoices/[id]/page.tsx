import Link from 'next/link';
import { notFound } from 'next/navigation';
import { fill } from '@/lib/i18n';
import { fmtDate } from '@/lib/format';
import { requireCustomer } from '@/modules/auth/session';
import { balanceOf, isOverdue, LinesTable, PaymentsList, Totals, WaybillCard } from '@/modules/billing/components';
import { TransferForm } from '@/modules/billing/forms';
import { dict } from '@/modules/billing/i18n';
import { billingRepo } from '@/modules/billing/repo';
import { bankDetails } from '@/modules/billing/settings';
import { waybillFor } from '@/modules/billing/waybill';
import { dedupeWaybill } from '@/modules/billing/waybill-fields';
import { Alert, Badge, ButtonLink, Card, FormSection, InfoGrid, Money, PageHead, StatusBadge } from '@/ui';

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ pay?: string }> }) {
  const { locale, id } = await params;
  const t = dict(locale);
  const c = await requireCustomer(locale);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await billingRepo.detail(id, c.id);
  if (!d) notFound();
  const inv = d.invoice;
  const payable = inv.status === 'unpaid' || inv.status === 'partially_paid';
  const balance = balanceOf(inv);
  const overdue = isOverdue(inv);
  const bank = bankDetails();
  const wb = dedupeWaybill((await waybillFor(inv, locale)).merged, c);
  const pending = d.payments.filter((p) => p.payment.method === 'bank_transfer' && p.payment.status === 'pending');
  const sent = (await searchParams).pay === 'sent';

  return (
    <>
      <PageHead
        back={{ href: `/${locale}/invoices`, label: t.back }}
        label={t.invoice}
        title={inv.invoiceNo}
        sub={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={inv.status} label={t.status[inv.status] ?? inv.status} />
            {overdue && <Badge tone="accent">{fill(t.overdueSince, { d: fmtDate(inv.dueDate, locale) })}</Badge>}
            {inv.status === 'paid' && inv.paidAt && <span className="text-sm text-muted">{fill(t.paidOn, { d: fmtDate(inv.paidAt, locale) })}</span>}
          </span>
        }
        action={<ButtonLink href={`/${locale}/invoices/${inv.id}/print`} target="_blank" variant="white" size="sm" icon="download">{t.print}</ButtonLink>}
      />

      {sent && <div className="mb-6"><Alert tone="success">{t.receiptSent}</Alert></div>}
      {inv.status === 'void' && <div className="mb-6"><Alert tone="info">{t.voided}</Alert></div>}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_400px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <div className="mb-6 flex flex-wrap items-start justify-between gap-6 border-b border-line pb-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/fxl-logo-primary.svg" alt="FXL" className="h-10 w-auto" />
              <div className="flex flex-col gap-1 text-sm">
                <span className="text-xs text-muted">{t.billTo}</span>
                <span className="text-ink">{c.companyName || c.fullName}</span>
                {c.companyName && <span className="text-body">{c.fullName}</span>}
                <span className="text-body"><bdi dir="ltr">{c.email}</bdi> · <bdi dir="ltr">{c.phone}</bdi></span>
                <span className="text-xs text-muted">{t.accountCode}: <bdi dir="ltr">{c.accountCode}</bdi></span>
              </div>
            </div>
            <InfoGrid cols={3} items={[
              { label: t.col.issued, value: fmtDate(inv.issuedAt, locale) },
              { label: t.col.due, value: <span className={overdue ? 'text-accent-text' : undefined}>{fmtDate(inv.dueDate, locale)}</span> },
              { label: t.order, value: <Link href={`/${locale}/orders/${inv.orderId}`} className="text-primary hover:underline"><bdi dir="ltr">{d.orderNo}</bdi></Link> },
            ]} />
            <h2 className="mt-8 mb-3 text-xl text-ink">{t.lines}</h2>
            <LinesTable lines={d.lines} currency={inv.currency} t={t} locale={locale} />
            <div className="mt-6 flex justify-end">
              <div className="w-full max-w-sm"><Totals inv={inv} t={t} /></div>
            </div>
            {inv.notes && <p className="mt-6 whitespace-pre-line rounded-xs bg-bg p-4 text-sm leading-relaxed text-body">{inv.notes}</p>}
          </Card>

          <WaybillCard wb={wb} t={t} en={locale === 'en'} orderNo={d.orderNo} />

          <Card title={t.payments}>
            <PaymentsList items={d.payments} t={t} locale={locale} />
          </Card>
        </div>

        {payable && (
          <div className="flex flex-col gap-6">
            <Card label={t.payTitle} title={<Money amount={balance} currency={inv.currency} className="text-[28px]" />}>
              {pending.map((p) => <div key={p.payment.id} className="mb-4"><Alert tone="warning">{fill(t.pendingTransfer, { a: `${Number(p.payment.amount).toFixed(2)} ${p.payment.currency}` })}</Alert></div>)}
              <FormSection title={t.transferTitle}>
                <p className="text-sm leading-relaxed text-body">{t.transferSub}</p>
                <div className="flex flex-col gap-2 rounded-xs bg-bg p-4">
                  <span className="text-xs text-muted">{t.bankDetails}</span>
                  <p className="text-sm leading-relaxed whitespace-pre-line text-ink" dir="auto">{bank.text}</p>
                  {bank.sample && <p className="text-xs text-warning">{t.bankSample}</p>}
                  <p className="text-xs text-body">{fill(t.transferRef, { n: inv.invoiceNo })}</p>
                </div>
                <TransferForm locale={locale} invoiceId={inv.id} orderId={inv.orderId} balance={balance} />
              </FormSection>
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
