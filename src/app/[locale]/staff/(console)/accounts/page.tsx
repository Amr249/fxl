import Link from '@/ui/link';
import { PAGE_SIZE, pageHref, pageNo, pageSlice } from '@/lib/paging';
import { searchQ, searchRows } from '@/lib/search';
import { accountsList } from '@/modules/billing/accounts';
import { dict } from '@/modules/billing/i18n';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Badge, Card, EmptyState, Money, PageHead, SearchBox, Table } from '@/ui';

// Customer accounts for the accountant: invoiced, paid and remaining per customer and currency.
export default async function AccountsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; page?: string }> }) {
  const { locale } = await params;
  await requireStaff(locale, ['finance']);
  const t = dict(locale);
  const f = t.fin;
  const sp = await searchParams;
  const q = searchQ(sp.q);
  const sd = staffDict(locale);
  // one grouped query gives every customer's balances and the totals. The search then looks through all the customers
  // (name, company, account code, phone) before they are cut into pages; the totals card keeps covering everyone.
  const { rows: all, totals } = await accountsList();
  const { rows, total, page } = pageSlice(searchRows(all, q, (x) => [x.customer.fullName, x.customer.companyName, x.customer.accountCode, x.customer.phone]), pageNo(sp.page));
  const base = `/${locale}/staff/accounts`;
  const href = pageHref(base, { q });

  return (
    <>
      <PageHead label={f.label} title={f.accountsTitle} sub={f.accountsSub} />

      {totals.length > 0 && (
        <Card title={f.totals} className="mb-6">
          <Table head={[f.currency, f.invoicesCount, f.invoiced, f.paidCol, f.remaining]}>
            {totals.map((m) => (
              <tr key={m.currency}>
                <td className="text-ink" dir="ltr">{m.currency}</td>
                <td className="text-body tabular-nums" dir="ltr">{m.invoices}</td>
                <td className="text-body"><Money amount={m.invoiced} currency={m.currency} /></td>
                <td className="text-body"><Money amount={m.paid} currency={m.currency} /></td>
                <td className="text-ink"><Money amount={m.remaining} currency={m.currency} /></td>
              </tr>
            ))}
          </Table>
        </Card>
      )}

      <Card>
        <SearchBox action={base} q={q} placeholder={f.searchCustomer} clearLabel={sd.search.clear} className="mb-5" />
        {!rows.length ? (q ? <EmptyState icon="search" title={sd.search.none} sub={sd.search.noneSub} /> : <EmptyState icon="user" title={f.noAccounts} />) : (
          <>
            <Table className="hidden md:block" head={[t.col.customer, f.currency, f.invoiced, f.paidCol, f.remaining, '']}>
              {rows.flatMap(({ customer: c, money }) => money.map((m, i) => (
                <tr key={`${c.id}-${m.currency}`}>
                  <td>
                    {i === 0 && (
                      <Link href={`${base}/${c.id}`} className="flex flex-col text-ink hover:text-primary">
                        <span>{c.companyName || c.fullName}</span>
                        <bdi dir="ltr" className="text-xs text-muted">{c.accountCode}</bdi>
                      </Link>
                    )}
                  </td>
                  <td className="text-body" dir="ltr">{m.currency}</td>
                  <td className="text-body"><Money amount={m.invoiced} currency={m.currency} /></td>
                  <td className="text-body"><Money amount={m.paid} currency={m.currency} /></td>
                  <td className="text-ink"><span className="flex flex-wrap items-center gap-2"><Money amount={m.remaining} currency={m.currency} />{m.overdue > 0 && <Badge tone="accent">{t.overdue}</Badge>}</span></td>
                  <td className="text-end">{i === 0 && <Link href={`${base}/${c.id}`} className="text-sm text-primary hover:underline">{f.statementLink}</Link>}</td>
                </tr>
              )))}
            </Table>
            <ul className="flex flex-col gap-2 md:hidden">
              {rows.map(({ customer: c, money }) => (
                <li key={c.id}>
                  <Link href={`${base}/${c.id}`} className="flex flex-col gap-2 rounded-xs bg-bg p-4">
                    <span className="flex items-center justify-between gap-2"><span className="text-ink">{c.companyName || c.fullName}</span><bdi dir="ltr" className="text-xs text-muted">{c.accountCode}</bdi></span>
                    {money.map((m) => (
                      <span key={m.currency} className="flex items-center justify-between gap-2 text-sm text-body">
                        <span>{f.remaining}{m.overdue > 0 && <> · <span className="text-accent-text">{t.overdue}</span></>}</span>
                        <Money amount={m.remaining} currency={m.currency} className="text-ink" />
                      </span>
                    ))}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="-mx-5 mt-5 -mb-5 sm:-mx-6 sm:-mb-6"><Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={href} /></div>
          </>
        )}
      </Card>
    </>
  );
}
