import Link from '@/ui/link';
import { notFound } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { PAGE_SIZE, pageHref, pageNo, pageSlice } from '@/lib/paging';
import { searchQ, searchRows } from '@/lib/search';
import { accountCustomer, statement, statementRange } from '@/modules/billing/accounts';
import { dict } from '@/modules/billing/i18n';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { ButtonLink, Card, EmptyState, InfoGrid, Input, Money, PageHead, SearchInput, Table } from '@/ui';

// Statement of one customer: invoices (debit) and confirmed payments (credit) with the running balance, per currency.
// Each currency's rows are shown 20 a page (?pUSD=2, ?pSAR=3 …). The four totals above the table always cover the whole
// statement, each row keeps its own running balance, and a page after the first opens with the balance brought forward.
// Search (?q=: invoice or order number, kind, payment method) only chooses which rows are listed. The four totals stay
// those of the whole statement; the found rows are not consecutive, so the balance column and the "brought forward"
// row are left out while searching (a balance next to scattered rows would read as their sum).
export default async function AccountStatementPage({ params, searchParams }: { params: Promise<{ locale: string; customerId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale, customerId } = await params;
  await requireStaff(locale, ['finance']);
  if (!/^[0-9a-f-]{36}$/i.test(customerId)) notFound();
  const c = await accountCustomer(customerId);
  if (!c) notFound();
  const t = dict(locale);
  const f = t.fin;
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const range = statementRange(one(sp.from), one(sp.to));
  const q = searchQ(sp.q);
  const sd = staffDict(locale);
  const blocks = await statement(c.id, range);
  const here = `/${locale}/staff/accounts/${c.id}`;
  const pageKey = (currency: string) => `p${currency}`;
  const pages = Object.fromEntries(blocks.map((b) => [pageKey(b.currency), pageNo(sp[pageKey(b.currency)])]));
  const qs = new URLSearchParams({ ...(range.from ? { from: range.from } : {}), ...(range.to ? { to: range.to } : {}) }).toString();

  return (
    <>
      <PageHead
        back={{ href: `/${locale}/staff/accounts`, label: f.accountsTitle }}
        label={f.statementTitle}
        title={c.companyName || c.fullName}
        sub={<span><bdi dir="ltr">{c.accountCode}</bdi> · <bdi dir="ltr">{c.phone}</bdi></span>}
        action={<ButtonLink href={`/${locale}/staff/accounts/${c.id}/print${qs ? `?${qs}` : ''}`} target="_blank" variant="white" size="sm" icon="download">{f.print}</ButtonLink>}
      />

      <Card className="mb-6">
        <form className="flex flex-wrap items-end gap-3">
          <SearchInput q={q} placeholder={f.searchMoves} clearLabel={sd.search.clear} className="w-full sm:w-72" />
          <label className="flex w-full flex-col gap-1.5 text-sm text-ink sm:w-44">{f.from}<Input type="date" name="from" defaultValue={range.from} dir="ltr" className="text-sm" /></label>
          <label className="flex w-full flex-col gap-1.5 text-sm text-ink sm:w-44">{f.to}<Input type="date" name="to" defaultValue={range.to} dir="ltr" className="text-sm" /></label>
          <button className="h-12 rounded-xs bg-bg px-4 text-sm text-primary hover:bg-tint">{f.show}</button>
          {(range.from || range.to) && <Link href={pageHref(here, { q })(1)} className="flex h-12 items-center px-2 text-sm text-muted hover:text-primary">{f.reset}</Link>}
        </form>
      </Card>

      {!blocks.length && <Card><EmptyState icon="document" title={f.noMoves} /></Card>}

      <div className="flex flex-col gap-6">
        {blocks.map((b) => {
          const key = pageKey(b.currency);
          const found = searchRows(b.rows, q, (r) => [r.invoiceNo, r.orderNo, t.kind[r.kind ?? ''], t.method[r.method ?? ''], r.type === 'invoice' ? f.invoiceRow : f.paymentRow]);
          const pg = pageSlice(found, pages[key]);
          // the other currencies stay on their page; a page of 1 is left out of the address
          const link = pageHref(here, { q, from: range.from, to: range.to, ...Object.fromEntries(Object.entries(pages).map(([k, v]) => [k, v > 1 && v])) }, key);
          const carried = pg.before.length ? pg.before[pg.before.length - 1].balance : b.opening;
          return (
          <div key={b.currency} id={`s-${b.currency}`} className="scroll-mt-24">
          <Card label={f.statementTitle} title={<bdi dir="ltr">{b.currency}</bdi>}>
            <InfoGrid cols={4} items={[
              { label: f.opening, value: <Money amount={b.opening} currency={b.currency} /> },
              { label: f.debit, value: <Money amount={b.debit} currency={b.currency} /> },
              { label: f.credit, value: <Money amount={b.credit} currency={b.currency} /> },
              { label: f.closing, value: <Money amount={b.closing} currency={b.currency} className={b.closing > 0 ? 'text-accent' : 'text-success'} /> },
            ]} />
            {!found.length ? <p className="mt-6 text-sm text-body">{q && b.rows.length ? sd.search.none : f.noMoves}</p> : (
              <Table className="mt-6" head={[f.date, f.description, f.debit, f.credit, ...(q ? [] : [f.balance])]}>
                {pg.page > 1 && !q && (
                  <tr className="bg-bg/60">
                    <td />
                    <td className="text-muted" colSpan={3}>{f.carried}</td>
                    <td className="text-ink"><Money amount={carried} currency={b.currency} /></td>
                  </tr>
                )}
                {pg.rows.map((r) => (
                  <tr key={r.key}>
                    <td className="whitespace-nowrap text-body">{fmtDate(r.at, locale)}</td>
                    <td className="min-w-56 text-body">
                      {r.type === 'invoice'
                        ? <>{f.invoiceRow} <Link href={`/${locale}/staff/invoices/${r.invoiceId}`} className="text-primary hover:underline"><bdi dir="ltr">{r.invoiceNo}</bdi></Link> · {t.kind[r.kind ?? 'other'] ?? r.kind}</>
                        : <>{f.paymentRow} · {t.method[r.method ?? ''] ?? r.method} · {f.forInvoice} <Link href={`/${locale}/staff/invoices/${r.invoiceId}`} className="text-primary hover:underline"><bdi dir="ltr">{r.invoiceNo}</bdi></Link></>}
                      <bdi dir="ltr" className="block text-xs text-muted">{r.orderNo}</bdi>
                    </td>
                    <td className="text-ink">{r.debit ? <Money amount={r.debit} currency={b.currency} /> : '—'}</td>
                    <td className="text-ink">{r.credit ? <Money amount={r.credit} currency={b.currency} /> : '—'}</td>
                    {!q && <td className="text-ink"><Money amount={r.balance} currency={b.currency} /></td>}
                  </tr>
                ))}
              </Table>
            )}
            <div className="-mx-5 mt-5 -mb-5 sm:-mx-6 sm:-mb-6"><Pager d={sd} page={pg.page} total={pg.total} size={PAGE_SIZE} href={(p) => `${link(p)}#s-${b.currency}`} /></div>
          </Card>
          </div>
          );
        })}
      </div>
    </>
  );
}
