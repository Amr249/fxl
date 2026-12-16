import { redirect } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { lastPage, PAGE_SIZE, pageHref, pageNo } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { dict } from '@/modules/billing/i18n';
import { isReceiptMethod } from '@/modules/billing/kinds';
import { billingRepo } from '@/modules/billing/repo';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { ButtonLink, Card, cx, EmptyState, Money, PageHead, SearchBox, StatusBadge, Table, TabLinks } from '@/ui';
import Link from '@/ui/link';
import { Bulk, RowActions, RowCheck, SelectAll } from '@/ui/table-kit';
import { paymentBulkConfirmAction } from '@/modules/billing/staff-actions';

const STATUSES = ['pending', 'paid', 'rejected'];

/** Every payment, whatever the method; transfers waiting for review come first. A row opens the payment, where a transfer is reviewed. */
export default async function StaffPaymentsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ page?: string; status?: string; q?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['finance']);
  const t = dict(locale);
  const sd = staffDict(locale);
  const status = STATUSES.includes(sp.status ?? '') ? sp.status : undefined;
  const page = pageNo(sp.page);
  const q = searchQ(sp.q);
  const [{ rows, total }, counts] = await Promise.all([billingRepo.paymentsList({ status, q, page }), billingRepo.paymentCounts()]);
  const base = `/${locale}/staff/payments`;
  const href = pageHref(base, { q, status });
  if (!rows.length && total > 0 && page > 1) redirect(href(lastPage(total)));
  const all = Object.values(counts).reduce((a, n) => a + n, 0);

  return (
    <>
      <PageHead title={t.staff.payments} action={<ButtonLink href={`${base}/new`} variant="accent" icon="plus">{t.staff.recordLabel}</ButtonLink>} />
      <div className="flex flex-col gap-4">
        <TabLinks tabs={[
          { href: pageHref(base, { q })(1), label: t.tabs.all, active: !status, count: all },
          ...STATUSES.map((x) => ({ href: pageHref(base, { q, status: x })(1), label: t.payStatus[x], active: status === x, count: counts[x] ?? 0 })),
        ]} />
        <Card pad={false}>
          <SearchBox action={base} q={q} placeholder={t.staff.searchPay} clearLabel={sd.search.clear} keep={{ status }} />
          {rows.length ? (
            <Bulk ids={rows.map((r) => r.payment.id)} locale={locale} actions={[
              // confirming a transfer as sent (to change the amount or reject, open the payment)
              { key: 'confirm', label: t.staff.confirm, icon: 'check', action: paymentBulkConfirmAction, confirm: `${t.staff.confirm}?` },
            ]}>
            <Table head={[<SelectAll key="all" />, t.col.customer, t.col.invoice, t.col.amount, t.col.method, t.col.date, t.col.status, '']}>
              {rows.map((r) => {
                const review = r.payment.status === 'pending' && isReceiptMethod(r.payment.method);
                return (
                  <tr key={r.payment.id} className={cx(review && 'bg-tint/40')}>
                    <td className="w-10"><RowCheck id={r.payment.id} label={r.invoiceNo} /></td>
                    <td><span className="block text-ink">{r.companyName || r.customerName}</span><bdi dir="ltr" className="text-xs text-muted">{r.accountCode}</bdi></td>
                    <td className="whitespace-nowrap">
                      <Link href={`/${locale}/staff/invoices/${r.payment.invoiceId}`} className="block text-primary hover:text-accent-text"><bdi dir="ltr">{r.invoiceNo}</bdi></Link>
                      <bdi dir="ltr" className="text-xs text-muted">{r.orderNo}</bdi>
                    </td>
                    <td className="whitespace-nowrap"><Money amount={r.payment.amount} currency={r.payment.currency} /></td>
                    <td className="whitespace-nowrap text-body">{t.method[r.payment.method] ?? r.payment.method}</td>
                    <td className="whitespace-nowrap text-body">{fmtDate(r.payment.paidAt ?? r.payment.createdAt, locale)}</td>
                    <td><StatusBadge status={r.payment.status === 'rejected' ? 'failed' : r.payment.status} label={t.payStatus[r.payment.status] ?? r.payment.status} /></td>
                    <td className="w-12"><RowActions locale={locale} view={`${base}/${r.payment.id}`} /></td>
                  </tr>
                );
              })}
            </Table>
            </Bulk>
          ) : <div className="p-5 sm:p-6"><EmptyState icon={q ? 'search' : 'cash'} title={q ? sd.search.none : t.staff.noPayments} /></div>}
          <Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={href} />
        </Card>
      </div>
    </>
  );
}
