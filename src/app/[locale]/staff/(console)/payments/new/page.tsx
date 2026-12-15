import { notFound, redirect } from 'next/navigation';
import { lastPage, PAGE_SIZE, pageHref, pageNo } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { balanceOf } from '@/modules/billing/components';
import { RecordPaymentForm } from '@/modules/billing/forms';
import { dict } from '@/modules/billing/i18n';
import { isReceiptMethod } from '@/modules/billing/kinds';
import { billingRepo } from '@/modules/billing/repo';
import { isUuid } from '@/modules/staff-entry/access';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Alert, Card, EmptyState, Icon, InfoGrid, Money, PageHead, SearchBox } from '@/ui';
import Link from '@/ui/link';

/** A payment the customer made outside the portal: an unpaid invoice → the payment form → the recorded payment. */
export default async function StaffNewPaymentPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ invoice?: string; q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['finance']);
  const t = dict(locale);
  const sd = staffDict(locale);
  const list = `/${locale}/staff/payments`;
  const base = `${list}/new`;
  const head = <PageHead title={t.staff.recordLabel} back={{ href: list, label: t.staff.payments }} />;

  if (sp.invoice) {
    const d = isUuid(sp.invoice) ? await billingRepo.detail(sp.invoice) : null;
    if (!d) notFound();
    const inv = d.invoice;
    if (!['unpaid', 'partially_paid'].includes(inv.status)) redirect(`/${locale}/staff/invoices/${inv.id}`);
    const waiting = d.payments.find((p) => p.payment.status === 'pending' && isReceiptMethod(p.payment.method));
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col">
        {head}
        <div className="flex flex-col gap-5">
          <Card label={`01 · ${t.col.invoice}`} title={d.customer.companyName || d.customer.fullName}
            action={<Link href={base} className="text-sm text-primary underline underline-offset-4 hover:text-accent-text">{t.staff.changeInvoice}</Link>}>
            <InfoGrid cols={4} items={[
              { label: t.col.invoice, value: <Link href={`/${locale}/staff/invoices/${inv.id}`} className="text-primary hover:underline"><bdi dir="ltr">{inv.invoiceNo}</bdi></Link> },
              { label: t.col.order, value: <bdi dir="ltr">{d.orderNo}</bdi> },
              { label: t.staff.total, value: <Money amount={inv.total} currency={inv.currency} /> },
              { label: t.staff.invoiceBalance, value: <Money amount={balanceOf(inv)} currency={inv.currency} /> },
            ]} />
          </Card>
          {waiting && <Alert>{t.staff.pendingWarn} <Link href={`${list}/${waiting.payment.id}`} className="underline underline-offset-4">{t.staff.openPending}</Link></Alert>}
          <Card label={`02 · ${t.staff.recordLabel}`}><RecordPaymentForm key={inv.id} locale={locale} invoiceId={inv.id} orderId={inv.orderId} balance={balanceOf(inv)} go /></Card>
        </div>
      </div>
    );
  }

  const q = searchQ(sp.q);
  const page = pageNo(sp.page);
  const { rows, total } = await billingRepo.staffList({ open: true, q, page });
  const href = pageHref(base, { q });
  if (!rows.length && total > 0 && page > 1) redirect(href(lastPage(total)));
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col">
      {head}
      <Card label="01" title={t.staff.pickInvoice} pad={false}>
        <SearchBox action={base} q={q} placeholder={t.staff.search} clearLabel={sd.search.clear} />
        {rows.length ? (
          <>
            <ul className="flex flex-col">
              {rows.map((r) => (
                <li key={r.id} className="border-b border-line last:border-0">
                  <Link href={`${base}?invoice=${r.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5 hover:bg-bg sm:px-6">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] text-ink">{r.companyName || r.customerName}</span>
                      <span className="block truncate text-xs text-muted"><bdi dir="ltr">{r.invoiceNo}</bdi> · <bdi dir="ltr">{r.orderNo}</bdi></span>
                    </span>
                    <Money amount={balanceOf(r)} currency={r.currency} className="text-sm text-ink" />
                    <span className="inline-flex items-center gap-1 text-sm text-primary">{t.staff.pick}<Icon name="chevron-left" size={16} className="ltr:rotate-180" /></span>
                  </Link>
                </li>
              ))}
            </ul>
            <Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={href} />
          </>
        ) : <div className="p-5 sm:p-6"><EmptyState icon={q ? 'search' : 'invoice'} title={q ? sd.search.none : t.staff.noOpen} /></div>}
      </Card>
    </div>
  );
}
