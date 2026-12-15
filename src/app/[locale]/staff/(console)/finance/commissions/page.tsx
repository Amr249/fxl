import Link from '@/ui/link';
import { fmtDate } from '@/lib/format';
import { pageHref, pageNo, pageSlice, PAGE_SIZE } from '@/lib/paging';
import { searchQ, searchRows } from '@/lib/search';
import { usd0 } from '@/modules/finance/components';
import { dict } from '@/modules/finance/i18n';
import { SumList } from '@/modules/performance/components';
import { lastMonths, monthLabel, monthRange } from '@/modules/performance/period';
import { perfRepo } from '@/modules/performance/repo';
import { addSum, commissionFor, type Sums } from '@/modules/performance/service';
import { perfDict } from '@/modules/performance/i18n';
import { StaffRateForm } from '@/modules/staff/components';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Badge, Card, EmptyState, Frame, LiveFilter, Money, PageHead, SearchBox, SearchInput, Select, Stat, Table } from '@/ui';

/**
 * Accountant and admin: the commission of every sales employee for a Saudi calendar month.
 * The figures come from `commissionFor`, the same calculation the employee sees on the performance page.
 * The rate of each employee is edited here; it applies to every month shown, past ones included.
 */
export default async function FinanceCommissionsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ month?: string; staff?: string; q?: string; oq?: string; page?: string; op?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['finance']);
  const t = dict(locale);
  const c = t.commissions;
  const months = lastMonths(24);
  const month = months.includes(sp.month ?? '') ? sp.month! : months[0];
  const base = `/${locale}/staff/finance/commissions`;
  const monthQs = month === months[0] ? '' : `month=${month}`;

  const staff = await perfRepo.salesStaff();
  const { rows: orders, totals, perStaff } = await commissionFor(staff, monthRange(month)!);

  const list = staff.map((u) => {
    const mine = orders.filter((o) => o.ownerId === u.id);
    const net: Sums = {};
    for (const o of mine) if (o.net !== null && o.currency) addSum(net, o.currency, o.net);
    return { id: u.id, name: u.name, rate: Number(u.commissionRate), rateRaw: u.commissionRate, orders: mine.length, pending: mine.filter((o) => o.net === null).length, net, commission: perStaff.get(u.id) ?? {} };
  });
  const totalNet: Sums = {};
  const totalCommission: Sums = {};
  for (const [cur, x] of Object.entries(totals)) { totalNet[cur] = x.net; totalCommission[cur] = x.commission; }
  const pending = list.reduce((n, r) => n + r.pending, 0);

  const open = list.find((r) => r.id === sp.staff);
  const openOrders = open ? orders.filter((o) => o.ownerId === open.id) : [];
  // two different lists, so two boxes: employees by name (?q=), the open employee's orders by number or customer (?oq=).
  // The totals rows and the tiles stay those of everyone / of the whole month.
  const q = searchQ(sp.q);
  const oq = open ? searchQ(sp.oq) : undefined;
  const pg = pageSlice(searchRows(list, q, (r) => [r.name]), pageNo(sp.page));
  const og = pageSlice(searchRows(openOrders, oq, (o) => [o.orderNo, o.customer]), pageNo(sp.op));
  // opening or closing an employee keeps the page of the employees list; the orders list starts again at its first page
  const href = (id?: string) => { const qs = [monthQs, id ? `staff=${id}` : '', q ? `q=${encodeURIComponent(q)}` : '', pg.page > 1 ? `page=${pg.page}` : ''].filter(Boolean).join('&'); return qs ? `${base}?${qs}` : base; };
  const keep = { month: month === months[0] ? undefined : month, staff: open?.id, q, oq };
  const pageLink = pageHref(base, { ...keep, op: og.page > 1 ? og.page : undefined });
  const ordersLink = pageHref(base, { ...keep, page: pg.page > 1 ? pg.page : undefined }, 'op');
  const sd = staffDict(locale);
  const dash = <span className="text-muted">—</span>;
  const ordersCell = (n: number, wait: number) => (
    <td className="tabular-nums">{n}{wait > 0 && <span className="block text-xs text-muted">{c.notCounted.replace('{n}', String(wait))}</span>}</td>
  );

  return (
    <>
      <PageHead label={t.label} title={c.title} sub={c.sub} />
      <Frame cols={4} className="mb-6">
        <Stat compact icon="user" label={c.kpiStaff} value={String(list.length)} />
        <Stat compact icon="document" label={c.kpiOrders} value={String(orders.length)} sub={pending ? c.notCounted.replace('{n}', String(pending)) : undefined} />
        <Stat compact icon="calculator" label={`${c.kpiNet} · USD`} value={<bdi dir="ltr">{usd0(totals.USD?.net ?? 0)}</bdi>} />
        <Stat compact tone="primary" icon="cash" label={`${c.kpiCommission} · USD`} value={<bdi dir="ltr">{usd0(totals.USD?.commission ?? 0)}</bdi>} />
      </Frame>

      <div className="flex flex-col gap-5">
        <Card pad={false}>
          <LiveFilter action={base} className="flex flex-wrap items-end gap-3 border-b border-line p-5 sm:p-6">
            {open && <input type="hidden" name="staff" value={open.id} />}
            {oq && <input type="hidden" name="oq" value={oq} />}
            <SearchInput q={q} placeholder={c.search} clearLabel={sd.search.clear} className="w-full sm:w-72" />
            <label className="flex min-w-0 flex-1 flex-col gap-2 sm:w-56 sm:flex-none">
              <span className="text-xs text-muted">{c.month}</span>
              <Select name="month" defaultValue={month === months[0] ? '' : month}>
                {months.map((m) => <option key={m} value={m === months[0] ? '' : m}>{monthLabel(m, locale)}</option>)}
              </Select>
            </label>
            <p className="ms-auto max-w-md text-xs text-muted">{c.notCountedHint}</p>
          </LiveFilter>
          {pg.rows.length ? (
            <Table head={[c.colEmployee, c.colRate, c.colOrders, c.colNet, c.colCommission]}>
              {pg.rows.map((r) => (
                <tr key={r.id} className={r.id === open?.id ? 'bg-bg/60' : undefined}>
                  <td className="whitespace-nowrap"><Link href={href(r.id === open?.id ? undefined : r.id)} title={c.showOrders} className="text-ink hover:text-primary">{r.name}</Link></td>
                  <td><StaffRateForm key={r.rateRaw} t={perfDict(locale).staff} locale={locale} id={r.id} commissionRate={r.rateRaw} /></td>
                  {ordersCell(r.orders, r.pending)}
                  <td><SumList sums={r.net} /></td>
                  <td><SumList sums={r.commission} className="text-ink" /></td>
                </tr>
              ))}
              <tr className="bg-bg/60 text-ink">
                <td colSpan={2}>{t.total}</td>
                {ordersCell(orders.length, pending)}
                <td><SumList sums={totalNet} /></td>
                <td><SumList sums={totalCommission} /></td>
              </tr>
            </Table>
          ) : <div className="p-5 sm:p-6">{list.length ? <EmptyState title={sd.search.none} icon="search" /> : <EmptyState title={c.empty} icon="user" />}</div>}
          <Pager d={sd} page={pg.page} total={pg.total} size={PAGE_SIZE} href={pageLink} />
        </Card>

        {open && (
          <Card pad={false}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-5 sm:p-6">
              <h2 className="text-ink">{c.ordersOf.replace('{name}', open.name)} · {monthLabel(month, locale)}</h2>
              <p className="text-sm text-muted">{c.colRate}: <bdi dir="ltr" className="text-ink">{open.rate}%</bdi></p>
            </div>
            {openOrders.length > 0 && <SearchBox action={base} name="oq" q={oq} placeholder={c.searchOrders} clearLabel={sd.search.clear} keep={{ month: keep.month, staff: open.id, q }} />}
            {og.rows.length ? (
              <Table head={[c.colOrder, c.colCustomer, c.colCompleted, c.colInvoice, c.colCost, c.colNet, c.colCommission]}>
                {og.rows.map((o) => (
                  <tr key={o.orderId}>
                    <td><Link href={`/${locale}/staff/finance/profit/${o.orderId}`} className="text-ink hover:text-primary"><bdi dir="ltr">{o.orderNo}</bdi></Link></td>
                    <td>{o.customer}</td>
                    <td className="whitespace-nowrap">{fmtDate(o.completedAt, locale)}</td>
                    <td>
                      {o.invoiceTotal === null || !o.currency ? <span className="text-muted">{c.noInvoice}</span> : (
                        <span className="flex flex-wrap items-center gap-2"><Money amount={o.invoiceTotal} currency={o.currency} />{!o.paid && <Badge>{c.unpaid}</Badge>}</span>
                      )}
                    </td>
                    <td>{o.cost === null ? <Badge tone="warning">{c.noCost}</Badge> : <Money amount={o.cost} currency={o.currency ?? ''} />}</td>
                    <td>{o.net === null || !o.currency ? dash : <Money amount={o.net} currency={o.currency} className={o.net < 0 ? 'text-accent-text' : undefined} />}</td>
                    <td>{o.currency ? <Money amount={o.commission} currency={o.currency} className="text-ink" /> : dash}</td>
                  </tr>
                ))}
                <tr className="bg-bg/60 text-ink">
                  <td colSpan={5}>{t.total}</td>
                  <td><SumList sums={open.net} /></td>
                  <td><SumList sums={open.commission} /></td>
                </tr>
              </Table>
            ) : <div className="p-5 sm:p-6">{openOrders.length ? <EmptyState title={sd.search.none} icon="search" /> : <EmptyState title={c.emptyOrders} icon="cash" />}</div>}
            <Pager d={sd} page={og.page} total={og.total} size={PAGE_SIZE} href={ordersLink} />
          </Card>
        )}
      </div>
    </>
  );
}
