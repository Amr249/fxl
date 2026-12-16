import Link from '@/ui/link';
import { fmtValid } from '@/modules/quotes/components';
import { ApprovalForm, CreditDecisionForm } from '@/modules/quotes/forms';
import { dict } from '@/modules/quotes/i18n';
import { quotesRepo } from '@/modules/quotes/repo';
import { fmtDate } from '@/lib/format';
import { fill } from '@/lib/i18n';
import { PAGE_SIZE, pageHref, pageNo, pageSlice } from '@/lib/paging';
import { searchQ, searchRows } from '@/lib/search';
import { ExpenseDecisionForm } from '@/modules/finance/forms';
import { dict as financeDict } from '@/modules/finance/i18n';
import { financeRepo } from '@/modules/finance/repo';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Card, EmptyState, Money, PageHead, SearchBox, Table, TabLinks } from '@/ui';
import { Bulk, RowActions, RowCheck, SelectAll, type BulkAction } from '@/ui/table-kit';
import { approvalBulkAction } from '@/modules/quotes/actions';
import { entryBulkAction } from '@/modules/finance/actions';
import { bulkText } from '@/modules/staff/bulk-i18n';

/**
 * Management only, everything that waits for the owner in four sections: discounts and sale-price changes (quotes held
 * back from the customer), expenses the accountant recorded, and credit sale requests.
 * Each section shows 20 rows a page with its own page number in the address (?dp= discounts, ?pp= prices, ?ep= expenses,
 * ?cp= credit). One search box (?q=) looks in all four waiting lists, whole, before they are cut into pages; with a
 * search the counts in the tabs and titles are of what was found.
 */
const KEYS = { discount: 'dp', price: 'pp', expense: 'ep', credit: 'cp' } as const;
type Section = keyof typeof KEYS;

export default async function StaffApprovalsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ dp?: string; pp?: string; ep?: string; cp?: string; q?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, []); // no role listed: only admin passes
  const q = dict(locale);
  const t = q.approvals;
  const f = financeDict(locale);
  const find = searchQ(sp.q);
  const [allQuotes, allExpenses, allCredit] = await Promise.all([quotesRepo.pendingApprovals(), financeRepo.pendingExpenses(), quotesRepo.pendingCredit()]);
  const waiting = allQuotes.length + allExpenses.length + allCredit.length;
  const quotes = searchRows(allQuotes, find, (r) => [r.orderNo, r.customerName, r.accountCode, r.staffName]);
  const expenses = searchRows(allExpenses, find, (e) => [e.entryNo, e.description, e.party, e.categoryAr, e.categoryEn, e.creator, e.orderNo, e.containerNo]);
  const credit = searchRows(allCredit, find, (r) => [r.orderNo, r.customerName, r.accountCode, r.staffName, r.reason]);
  // a quote priced below the previous one is a sale-price change (it may carry a discount too); the rest are plain discounts
  const rows = quotes.filter((r) => r.baseTotal === null);
  const prices = quotes.filter((r) => r.baseTotal !== null);
  const sd = staffDict(locale);
  const pg = { discount: pageSlice(rows, pageNo(sp.dp)), price: pageSlice(prices, pageNo(sp.pp)), expense: pageSlice(expenses, pageNo(sp.ep)), credit: pageSlice(credit, pageNo(sp.cp)) };
  // the link of a section's page keeps the other sections on their page and jumps back to the section
  const others = { q: find, ...Object.fromEntries((Object.keys(KEYS) as Section[]).map((k) => [KEYS[k], pg[k].page > 1 && pg[k].page])) };
  const pager = (k: Section) => {
    const link = pageHref(`/${locale}/staff/approvals`, others, KEYS[k]);
    return <Pager d={sd} page={pg[k].page} total={pg[k].total} size={PAGE_SIZE} href={(p) => `${link(p)}#${k}`} />;
  };
  const b = bulkText(locale);
  // approve / reject many at once; each row still has its own form (with a note) at the end
  const decide = (what: 'quote' | 'credit'): BulkAction[] => [
    { key: 'approve', label: b.approve, icon: 'check', action: approvalBulkAction, extra: { cmd: 'approve', what } },
    { key: 'reject', label: b.reject, icon: 'close', action: approvalBulkAction, extra: { cmd: 'reject', what }, danger: true },
  ];
  const head = (title: string, n: number) => <span className="flex items-center gap-2">{title}<span className="rounded-xs bg-bg px-1.5 text-xs text-muted">{n}</span></span>;
  const orderCell = (r: { orderId: string; orderNo: string; version?: number }) => (
    <td className="whitespace-nowrap">
      <Link href={`/${locale}/staff/orders/${r.orderId}`} className="text-ink hover:text-primary"><bdi dir="ltr">{r.orderNo}</bdi></Link>
      {r.version !== undefined && <span className="block text-xs text-muted" dir="ltr">v{r.version}</span>}
    </td>
  );
  const customerCell = (r: { customerId: string; customerName: string; accountCode: string }) => (
    <td>
      <Link href={`/${locale}/staff/customers/${r.customerId}`} className="text-ink hover:text-primary">{r.customerName}</Link>
      <span className="block text-xs text-muted"><bdi dir="ltr">{r.accountCode}</bdi></span>
    </td>
  );

  return (
    <>
      <PageHead title={t.title} />
      {(waiting > 0 || find) && <SearchBox action={`/${locale}/staff/approvals`} q={find} placeholder={t.search} clearLabel={sd.search.clear} className="mb-4 rounded-xs bg-white p-3" />}
      <div className="mb-5">
        <TabLinks tabs={[
          { href: '#discount', label: t.sections.discount, count: rows.length },
          { href: '#price', label: t.sections.price, count: prices.length },
          { href: '#expense', label: t.sections.expense, count: expenses.length },
          { href: '#credit', label: t.sections.credit, count: credit.length },
        ]} />
      </div>
      <div id="discount" className="scroll-mt-24">
      <Card title={head(t.sections.discount, rows.length)} pad={false}>
        {!rows.length ? <div className="p-5 pt-0 sm:p-6 sm:pt-0">{find ? <EmptyState title={sd.search.none} icon="search" /> : <EmptyState title={t.empty} icon="check" />}</div> : (
          <Bulk ids={pg.discount.rows.map((r) => String(r.id))} locale={locale} actions={decide('quote')}>
          <Table head={[<SelectAll key="all" />, t.colOrder, t.colCustomer, t.colStaff, t.colList, t.colDiscount, t.colTotal, t.colValid, '']}>
            {pg.discount.rows.map((r) => (
              <tr key={r.id}>
                <td className="w-10"><RowCheck id={String(r.id)} label={r.orderNo} /></td>
                {orderCell(r)}
                {customerCell(r)}
                <td className="text-body">{r.staffName ?? '—'}</td>
                <td className="text-body"><Money amount={r.listTotal ?? r.total} currency={r.currency} /></td>
                <td className="text-accent-text"><Money amount={r.discount} currency={r.currency} /></td>
                <td className="text-ink"><Money amount={r.total} currency={r.currency} /></td>
                <td className="whitespace-nowrap text-body">{fmtValid(r.validUntil, locale)}</td>
                <td><ApprovalForm locale={locale} quoteId={r.id} /></td>
              </tr>
            ))}
          </Table>
          </Bulk>
        )}
        {pager('discount')}
      </Card>
      </div>

      {/* Sale-price change: a non-admin priced the order below the previous quote the customer received. */}
      <div id="price" className="mt-6 scroll-mt-24">
      <Card title={head(t.sections.price, prices.length)} pad={false}>
        {!prices.length ? <div className="p-5 pt-0 sm:p-6 sm:pt-0">{find ? <EmptyState title={sd.search.none} icon="search" /> : <EmptyState title={t.emptyPrice} icon="check" />}</div> : (
          <Bulk ids={pg.price.rows.map((r) => String(r.id))} locale={locale} actions={decide('quote')}>
          <Table head={[<SelectAll key="all" />, t.colOrder, t.colCustomer, t.colStaff, t.colOld, t.colNew, t.colDiff, t.colDiscount, t.colValid, '']}>
            {pg.price.rows.map((r) => {
              const now = Number(r.listTotal ?? r.total);
              return (
                <tr key={r.id}>
                  <td className="w-10"><RowCheck id={String(r.id)} label={r.orderNo} /></td>
                  {orderCell(r)}
                  {customerCell(r)}
                  <td className="text-body">{r.staffName ?? '—'}</td>
                  <td className="text-body"><Money amount={r.baseTotal!} currency={r.currency} /></td>
                  <td className="text-ink"><Money amount={now} currency={r.currency} /></td>
                  <td className="text-accent-text"><Money amount={now - Number(r.baseTotal)} currency={r.currency} /></td>
                  <td className="text-body">{Number(r.discount) > 0 ? <Money amount={r.discount} currency={r.currency} /> : '—'}</td>
                  <td className="whitespace-nowrap text-body">{fmtValid(r.validUntil, locale)}</td>
                  <td><ApprovalForm locale={locale} quoteId={r.id} /></td>
                </tr>
              );
            })}
          </Table>
          </Bulk>
        )}
        {pager('price')}
      </Card>
      </div>

      {/* Expenses the accountant recorded: they count only after management approves them. */}
      <div id="expense" className="mt-6 scroll-mt-24">
      <Card title={head(t.sections.expense, expenses.length)} pad={false}>
        {!expenses.length ? <div className="p-5 pt-0 sm:p-6 sm:pt-0">{find ? <EmptyState title={sd.search.none} icon="search" /> : <EmptyState title={f.approvals.empty} icon="check" />}</div> : (
          <Bulk ids={pg.expense.rows.map((e) => e.id)} locale={locale} actions={[
            { key: 'approve', label: b.approve, icon: 'check', action: entryBulkAction, extra: { cmd: 'approve' } },
            { key: 'reject', label: b.reject, icon: 'close', action: entryBulkAction, extra: { cmd: 'reject' }, danger: true },
          ]}>
          <Table head={[<SelectAll key="all" />, f.approvals.colNo, f.approvals.colCategory, f.approvals.colDescription, f.approvals.colAmount, f.approvals.colUsd, f.approvals.colBy, '', '']}>
            {pg.expense.rows.map((e) => (
              <tr key={e.id}>
                <td className="w-10"><RowCheck id={e.id} label={e.entryNo} /></td>
                <td className="whitespace-nowrap">
                  <Link href={`/${locale}/staff/finance/entries/${e.id}`} className="text-ink hover:text-primary"><bdi dir="ltr">{e.entryNo}</bdi></Link>
                  <span className="block text-xs text-muted">{fmtDate(e.day, locale)}</span>
                </td>
                <td className="text-body">
                  {(locale !== 'ar' ? e.categoryEn : e.categoryAr) ?? '—'}
                  {e.costType && <span className="block text-xs text-muted">{f.costType[e.costType] ?? e.costType}{e.containerNo ? <> · <bdi dir="ltr">{e.containerNo}</bdi></> : null}{e.orderNo ? <> · <bdi dir="ltr">{e.orderNo}</bdi></> : null}</span>}
                </td>
                <td className="max-w-72 text-body"><span className="line-clamp-2">{e.description}</span>{e.party && <span className="block text-xs text-muted">{e.party}</span>}</td>
                <td className="text-body"><Money amount={e.amount} currency={e.currency} /></td>
                <td className="text-ink"><Money amount={e.amountUsd} currency="USD" /></td>
                <td className="text-body">{e.creator ?? '—'}</td>
                <td><ExpenseDecisionForm locale={locale} id={e.id} /></td>
                <td className="w-12"><RowActions locale={locale} view={`/${locale}/staff/finance/entries/${e.id}`} /></td>
              </tr>
            ))}
          </Table>
          </Bulk>
        )}
        {pager('expense')}
      </Card>
      </div>

      {/* Credit sale: sales asked to let the customer pay later. */}
      <div id="credit" className="mt-6 scroll-mt-24">
      <Card title={head(t.sections.credit, credit.length)} pad={false}>
        {!credit.length ? <div className="p-5 pt-0 sm:p-6 sm:pt-0">{find ? <EmptyState title={sd.search.none} icon="search" /> : <EmptyState title={t.emptyCredit} icon="check" />}</div> : (
          <Bulk ids={pg.credit.rows.map((r) => r.id)} locale={locale} actions={decide('credit')}>
          <Table head={[<SelectAll key="all" />, t.colOrder, t.colCustomer, t.colStaff, t.colQuote, t.colDays, t.colReason, '']}>
            {pg.credit.rows.map((r) => (
              <tr key={r.id}>
                <td className="w-10"><RowCheck id={r.id} label={r.orderNo} /></td>
                {orderCell(r)}
                {customerCell(r)}
                <td className="text-body">{r.staffName ?? '—'}<span className="block text-xs text-muted">{fmtDate(r.createdAt, locale)}</span></td>
                <td className="text-body">{r.total ? <Money amount={r.total} currency={r.currency ?? 'USD'} /> : '—'}</td>
                <td className="whitespace-nowrap text-ink">{r.days ? fill(q.credit.nDays, { n: r.days }) : '—'}</td>
                <td className="max-w-72 text-body"><span className="line-clamp-3" dir="auto">{r.reason}</span></td>
                <td><CreditDecisionForm locale={locale} id={r.id} /></td>
              </tr>
            ))}
          </Table>
          </Bulk>
        )}
        {pager('credit')}
      </Card>
      </div>
    </>
  );
}
