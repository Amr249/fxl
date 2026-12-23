import Link from '@/ui/link';
import { notFound } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { fill, getDict } from '@/lib/i18n';
import { approves, invoiceScope } from '@/modules/billing/access';
import { balanceOf, invoiceBadge, isOverdue, LinesTable, PaymentsList, Totals } from '@/modules/billing/components';
import { DiscardDraftForm, DraftForm, InvoiceStepForm } from '@/modules/billing/draft-forms';
import { RecordPaymentForm, ReviewForm, VoidForm, WaybillForm } from '@/modules/billing/forms';
import { dict } from '@/modules/billing/i18n';
import { isReceiptMethod, staffStatus } from '@/modules/billing/kinds';
import { billingRepo } from '@/modules/billing/repo';
import { DUE_DAYS } from '@/modules/billing/service';
import { waybillFor } from '@/modules/billing/waybill';
import { seesMoney } from '@/modules/files/access';
import { requireStaff } from '@/modules/staff/session';
import { Alert, Badge, ButtonLink, Card, InfoGrid, Money, PageHead, Timeline } from '@/ui';

export default async function StaffInvoicePage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ new?: string }> }) {
  const { locale, id } = await params;
  const me = await requireStaff(locale, ['finance', 'ops', 'support']);
  const approver = approves(me.role);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t = dict(locale);
  const d = await billingRepo.detail(id);
  const { ownerId } = invoiceScope(me);
  if (!d || (ownerId && d.customer.ownerId !== ownerId)) notFound(); // a sales employee: their own customers
  const inv = d.invoice, c = d.customer;
  const status = staffStatus(inv);
  const unsent = inv.status === 'draft';
  const draft = status === 'draft'; // waiting for the accountant: still editable
  const made = (await searchParams).new === '1' && unsent;
  const [wb, containerNo, people] = await Promise.all([waybillFor(inv, locale), inv.containerId ? billingRepo.containerNo(inv.containerId) : null, billingRepo.people(inv)]);
  const by = (id: string | null) => (id && people[id]) || undefined;
  const payable = inv.status === 'unpaid' || inv.status === 'partially_paid';
  const pending = d.payments.filter((p) => isReceiptMethod(p.payment.method) && p.payment.status === 'pending');
  const voidable = inv.status === 'unpaid' && Number(inv.amountPaid) === 0 && !pending.length;

  return (
    <>
      <PageHead
        back={{ href: `/${locale}/staff/invoices${unsent ? `?status=${status}` : ''}`, label: t.staff.title }}
        label={t.staff.detail}
        title={inv.invoiceNo}
        sub={<span className="flex flex-wrap items-center gap-2">{invoiceBadge(status, t)}<Badge>{t.kind[inv.kind] ?? inv.kind}</Badge>{isOverdue(inv) && <Badge tone="accent">{t.overdue}</Badge>}</span>}
        action={<ButtonLink href={`/${locale}/invoices/${inv.id}/print?download=1`} target="_blank" variant="primary" size="sm" icon="download">
            {locale === 'ar' ? 'تحميل PDF' : locale === 'zh' ? '下载 PDF' : 'Download PDF'}
          </ButtonLink>}
      />
      {made && <div className="mb-6"><Alert tone="success">{draft ? t.staff.madeTeam : t.staff.madeApprover}</Alert></div>}
      {unsent && <div className="mb-6"><Alert tone="info">{draft ? t.fin.draftNote : t.fin.approvedNote}</Alert></div>}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_400px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <InfoGrid cols={3} items={[
              { label: t.col.customer, value: <span className="flex flex-col"><span>{c.companyName || c.fullName}</span><bdi dir="ltr" className="text-xs text-muted">{c.accountCode} · {c.country}</bdi></span> },
              { label: t.order, value: <bdi dir="ltr">{d.orderNo}</bdi> },
              { label: t.staff.orderStatus, value: (getDict(locale).orders.status as Record<string, string>)[d.orderStatus] ?? d.orderStatus },
              { label: t.col.issued, value: unsent ? t.fin.notIssued : fmtDate(inv.issuedAt, locale) },
              { label: t.col.due, value: fmtDate(inv.dueDate, locale) },
              { label: t.col.total, value: <Money amount={inv.total} currency={inv.currency} /> },
              ...(containerNo && inv.containerId ? [{ label: t.fin.container, value: <Link href={`/${locale}/staff/containers/${inv.containerId}`} className="text-primary hover:underline"><bdi dir="ltr">{containerNo}</bdi></Link> }] : []),
            ]} />
            {draft ? (
              <>
                <h2 className="mt-8 mb-2 text-xl text-ink">{t.fin.draftEdit}</h2>
                <p className="mb-6 text-sm leading-relaxed text-body">{t.fin.draftEditSub}</p>
                <DraftForm locale={locale} invoiceId={inv.id} currency={inv.currency} kind={inv.kind} notes={inv.notes}
                  lines={d.lines.map((l) => ({ labelAr: l.labelAr, labelEn: l.labelEn, qty: String(Number(l.qty)), unitPrice: Number(l.unitPrice) ? String(Number(l.unitPrice)) : '' }))} />
              </>
            ) : (
              <>
                <h2 className="mt-8 mb-3 text-xl text-ink">{t.lines}</h2>
                <LinesTable lines={d.lines} currency={inv.currency} t={t} locale={locale} />
                <div className="mt-6 flex justify-end"><div className="w-full max-w-sm"><Totals inv={inv} t={t} /></div></div>
                {inv.notes && <p className="mt-6 whitespace-pre-line rounded-xs bg-bg p-4 text-sm leading-relaxed text-body">{inv.notes}</p>}
              </>
            )}
          </Card>
          {approver && (
            <Card label={t.wb.title} title={t.wb.edit}>
              <p className="mb-6 text-sm leading-relaxed text-body">{t.wb.editSub}</p>
              <WaybillForm locale={locale} invoiceId={inv.id} auto={wb.auto} overrides={wb.overrides} />
            </Card>
          )}
          {!unsent && <Card title={t.payments}><PaymentsList items={d.payments} t={t} locale={locale} receipts={seesMoney(me.role)} /></Card>}
        </div>
        <div className="flex flex-col gap-6">
          {draft && approver && (
            <Card label={t.fin.approveTitle} title={<Money amount={inv.total} currency={inv.currency} />}>
              <p className="mb-4 text-sm leading-relaxed text-body">{t.fin.approveSub}</p>
              <InvoiceStepForm key="approve" locale={locale} invoiceId={inv.id} step="approve" />
            </Card>
          )}
          {status === 'approved' && (
            <Card label={t.fin.sendTitle} title={<Money amount={inv.total} currency={inv.currency} />}>
              <p className="mb-4 text-sm leading-relaxed text-body">{fill(t.fin.sendSub, { n: inv.dueDays ?? DUE_DAYS })}</p>
              <InvoiceStepForm key="send" locale={locale} invoiceId={inv.id} step="send" />
            </Card>
          )}
          {!(inv.status === 'void' && !inv.approvedAt) && (
            <Card>
              <Timeline items={[
                { title: t.fin.flow.request, meta: by(inv.createdBy) ?? t.fin.flow.auto, done: true },
                { title: t.fin.flow.approve, meta: inv.approvedAt ? [by(inv.approvedBy), fmtDate(inv.approvedAt, locale)].filter(Boolean).join(' · ') : undefined, done: !draft, current: draft },
                { title: t.fin.flow.send, meta: unsent ? undefined : [by(inv.sentBy), fmtDate(inv.issuedAt, locale)].filter(Boolean).join(' · '), done: !unsent, current: status === 'approved' },
              ]} />
            </Card>
          )}
          {status === 'approved' && approver && (
            <Card title={t.fin.withdrawTitle}>
              <p className="mb-4 text-sm leading-relaxed text-body">{t.fin.withdrawSub}</p>
              <InvoiceStepForm key="withdraw" locale={locale} invoiceId={inv.id} step="withdraw" />
            </Card>
          )}
          {unsent && (approver || (draft && inv.createdBy === me.id)) && (
            <Card title={t.fin.discardTitle}>
              <p className="mb-4 text-sm leading-relaxed text-body">{t.fin.discardSub}</p>
              <DiscardDraftForm locale={locale} invoiceId={inv.id} />
            </Card>
          )}
          {approver && pending.map((p) => (
            <Card key={p.payment.id} label={t.staff.paymentsTitle} title={<Money amount={p.payment.amount} currency={p.payment.currency} />}>
              <p className="mb-3 text-sm text-body">{t.staff.transferDate}: {fmtDate(p.payment.paidAt, locale)}</p>
              {p.payment.receiptFileId && <a href={`/api/files/${p.payment.receiptFileId}`} target="_blank" rel="noopener" className="mb-4 inline-block text-sm text-primary hover:underline">{t.staff.viewReceipt}</a>}
              <ReviewForm locale={locale} paymentId={p.payment.id} amount={p.payment.amount} />
            </Card>
          ))}
          {approver && payable && (
            <Card label={t.staff.recordLabel} title={<Money amount={balanceOf(inv)} currency={inv.currency} />}>
              <p className="mb-4 text-sm leading-relaxed text-body">{t.staff.recordSub}</p>
              <RecordPaymentForm locale={locale} invoiceId={inv.id} orderId={inv.orderId} balance={balanceOf(inv)} />
            </Card>
          )}
          {approver && voidable && (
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
