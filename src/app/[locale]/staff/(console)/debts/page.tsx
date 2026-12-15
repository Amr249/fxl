import Link from '@/ui/link';
import { fmtDate } from '@/lib/format';
import { fill } from '@/lib/i18n';
import { PAGE_SIZE, pageHref, pageNo, pageSlice } from '@/lib/paging';
import { searchQ, searchRows } from '@/lib/search';
import { AGING, overdueDebts, type Aging } from '@/modules/billing/accounts';
import { dict } from '@/modules/billing/i18n';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Badge, Card, EmptyState, Frame, Money, PageHead, SearchBox, Stat, Table } from '@/ui';

// Overdue debts for the accountant: unpaid invoices past their due date, per customer, with aging buckets per currency.
// The customers are shown 20 a page (the totals and the three numbers on top always cover everyone). Inside a customer's
// card at most 20 invoices are listed, oldest first; the rest open in the invoices list, which has its own pages.
export default async function DebtsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ page?: string; q?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['finance']);
  const t = dict(locale);
  const f = t.fin;
  const { customers, totals } = await overdueDebts();
  const invoicesCount = totals.reduce((a, x) => a + x.invoices, 0);
  const oldest = customers.reduce((a, x) => Math.max(a, x.oldest), 0);
  // the search looks through every customer with a late invoice (name, company, account code, phone, invoice and order
  // numbers) before the list is cut into pages; the numbers on top and the totals table keep covering everyone
  const q = searchQ(sp.q);
  const sd = staffDict(locale);
  const base = `/${locale}/staff/debts`;
  const found = searchRows(customers, q, (x) => [x.customer.fullName, x.customer.companyName, x.customer.accountCode, x.customer.phone, x.invoices.map((i) => [i.invoiceNo, i.orderNo])]);
  const pg = pageSlice(found, pageNo(sp.page));
  const href = pageHref(base, { q });

  const agingTable = (rows: Aging[], className?: string) => (
    <Table className={className} head={[f.currency, ...AGING.map((k) => f.aging[k]), f.totalDebt]}>
      {rows.map((a) => (
        <tr key={a.currency}>
          <td className="text-ink" dir="ltr">{a.currency}</td>
          {AGING.map((k) => <td key={k} className={k === 'd90p' && a[k] > 0 ? 'text-accent-text' : 'text-body'}>{a[k] ? <Money amount={a[k]} currency={a.currency} /> : '—'}</td>)}
          <td className="text-ink"><Money amount={a.total} currency={a.currency} /></td>
        </tr>
      ))}
    </Table>
  );

  return (
    <>
      <PageHead label={f.label} title={f.debtsTitle} sub={f.debtsSub} />
      <Frame cols={3} className="mb-6">
        <Stat tone="primary" icon="invoice" label={f.lateInvoices} value={invoicesCount} href={`/${locale}/staff/invoices?overdue=1`} />
        <Stat icon="user" label={f.lateCustomers} value={customers.length} />
        <Stat tone={oldest > 90 ? 'accent' : 'plain'} icon="clock" label={f.oldest} value={oldest ? fill(f.days, { n: oldest }) : '—'} />
      </Frame>

      {!customers.length ? <Card><EmptyState icon="success" title={f.noDebts} /></Card> : (
        <div className="flex flex-col gap-6">
          <Card label={f.totals} title={f.totalDebt}>{agingTable(totals)}</Card>

          <SearchBox action={base} q={q} placeholder={f.searchDebt} clearLabel={sd.search.clear} className="rounded-xs bg-white p-3" />
          {!found.length && <Card><EmptyState icon="search" title={sd.search.none} sub={sd.search.noneSub} /></Card>}
          {pg.rows.map(({ customer: c, aging, invoices }) => (
            <Card key={c.id} title={c.companyName || c.fullName}
              label={c.accountCode}
              action={<Link href={`/${locale}/staff/accounts/${c.id}`} className="text-sm text-primary hover:underline">{f.statementLink}</Link>}>
              {agingTable(aging, 'mb-6')}
              <Table head={[t.col.invoice, t.col.order, f.kind, t.col.due, f.daysOverdue, t.col.total, t.col.balance]}>
                {invoices.slice(0, PAGE_SIZE).map((i) => (
                  <tr key={i.id}>
                    <td className="whitespace-nowrap"><Link href={`/${locale}/staff/invoices/${i.id}`} className="text-ink hover:text-primary"><bdi dir="ltr">{i.invoiceNo}</bdi></Link></td>
                    <td className="whitespace-nowrap text-body"><bdi dir="ltr">{i.orderNo}</bdi></td>
                    <td className="whitespace-nowrap text-body">{t.kind[i.kind] ?? i.kind}</td>
                    <td className="whitespace-nowrap text-body">{fmtDate(i.dueDate, locale)}</td>
                    <td className="whitespace-nowrap"><Badge tone={i.days > 90 ? 'accent' : 'warning'}>{fill(f.days, { n: i.days })}</Badge></td>
                    <td className="text-body"><Money amount={i.total} currency={i.currency} /></td>
                    <td className="text-ink"><Money amount={i.balance} currency={i.currency} /></td>
                  </tr>
                ))}
              </Table>
              {invoices.length > PAGE_SIZE && (
                <p className="mt-4 text-sm">
                  <Link href={`/${locale}/staff/invoices?overdue=1&q=${encodeURIComponent(c.accountCode)}`} className="text-primary hover:underline">{fill(f.allLate, { n: invoices.length })}</Link>
                </p>
              )}
            </Card>
          ))}
          {pg.total > PAGE_SIZE && <div className="rounded-xs bg-white [&>nav]:border-t-0"><Pager d={sd} page={pg.page} total={pg.total} size={PAGE_SIZE} href={href} /></div>}
        </div>
      )}
    </>
  );
}
