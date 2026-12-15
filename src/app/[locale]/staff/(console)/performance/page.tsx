import Link from '@/ui/link';
import { fmtDate } from '@/lib/format';
import { PAGE_SIZE, pageHref, pageNo, pageSlice } from '@/lib/paging';
import { searchQ, searchRows } from '@/lib/search';
import { KpiTiles, OpsTiles, Rate, SumList } from '@/modules/performance/components';
import { perfDict } from '@/modules/performance/i18n';
import { errorRate, myOpsKpis, onTimeRate, OPS_COUNTS, opsTeam } from '@/modules/performance/ops';
import { isPeriod, lastMonths, monthLabel, monthRange, periodRange, PERIODS } from '@/modules/performance/period';
import { perfRepo } from '@/modules/performance/repo';
import { canSeeTeam, commissionFor, KPI_COUNTS, myKpis, teamPerformance } from '@/modules/performance/service';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Badge, Card, EmptyState, LiveFilter, Money, PageHead, SearchInput, Select, TabLinks, Table } from '@/ui';

const FILTER = 'flex flex-wrap items-end gap-3 border-b border-line p-5 sm:p-6';
const BOX = 'flex min-w-0 flex-1 flex-col gap-2 sm:w-56 sm:flex-none';

export default async function StaffPerformancePage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ tab?: string; period?: string; month?: string; staff?: string; q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale, ['support', 'ops']);
  const d = perfDict(locale);
  const lead = canSeeTeam(me);
  const admin = me.role === 'admin';
  // Operations see their own indicators only: no sales figures, no commission, no money. Management gets them as a tab.
  const tab = me.role === 'ops' ? 'myOps' : sp.tab === 'ops' && admin ? 'ops' : sp.tab === 'commission' ? 'commission' : sp.tab === 'team' && lead ? 'team' : 'mine';
  const period = isPeriod(sp.period) ? sp.period : 'today';
  const months = lastMonths(24);
  const month = months.includes(sp.month ?? '') ? sp.month! : months[0];
  const base = `/${locale}/staff/performance`;
  // The tables here are computed per employee / per order with a total row, so they are paged in memory: the total row
  // stays on every page and covers the whole list. Changing the tab or a filter goes back to page 1.
  const page = pageNo(sp.page);
  // the search narrows the rows listed; the total row keeps covering everyone / every order
  const q = searchQ(sp.q);
  const sd = staffDict(locale);
  const pager = (shown: { page: number; total: number }, keep: Record<string, string | false | undefined>) =>
    <Pager d={sd} page={shown.page} total={shown.total} size={PAGE_SIZE} href={pageHref(base, { ...keep, q })} />;
  const box = (placeholder: string) => <SearchInput q={q} placeholder={placeholder} clearLabel={sd.search.clear} className="sm:max-w-md sm:flex-1" />;
  const none = <div className="p-5 sm:p-6"><EmptyState title={sd.search.none} icon="search" /></div>;
  const keepPeriod = period !== 'today' && period;

  const tabs = (['mine', 'commission', ...(lead ? ['team'] : []), ...(admin ? ['ops'] : [])] as const).map((t) => ({ href: t === 'mine' ? base : `${base}?tab=${t}`, label: t === 'ops' ? d.ops.tab : d.tabs[t], active: t === tab }));
  const periodBox = (
    <label className={BOX}>
      <span className="text-xs text-muted">{d.period}</span>
      <Select name="period" defaultValue={period === 'today' ? '' : period}>
        {PERIODS.map((p) => <option key={p} value={p === 'today' ? '' : p}>{d.periods[p]}</option>)}
      </Select>
    </label>
  );
  const monthBox = (label: string) => (
    <label className={BOX}>
      <span className="text-xs text-muted">{label}</span>
      <Select name="month" defaultValue={month === months[0] ? '' : month}>
        {months.map((m) => <option key={m} value={m === months[0] ? '' : m}>{monthLabel(m, locale)}</option>)}
      </Select>
    </label>
  );

  let body;
  if (tab === 'myOps') {
    const kpi = await myOpsKpis(me.id, periodRange(period));
    body = (
      <Card pad={false}>
        <LiveFilter action={base} className={FILTER}>{periodBox}</LiveFilter>
        <div className="p-5 sm:p-6"><OpsTiles d={d} kpi={kpi} /></div>
      </Card>
    );
  } else if (tab === 'ops') {
    const { rows: all, total } = await opsTeam(periodRange(period));
    const shown = pageSlice(searchRows(all, q, (r) => [r.name]), page);
    const rows = shown.rows;
    const cells = (k: (typeof rows)[number]['kpi']) => (
      <>
        {OPS_COUNTS.map((f) => <td key={f} className="tabular-nums">{k[f]}</td>)}
        <td><Rate value={errorRate(k)} part={k.corrected} of={k.received} /></td>
        <td><Rate value={onTimeRate(k)} part={k.onTime} of={k.containers} /></td>
      </>
    );
    body = (
      <Card pad={false}>
        <LiveFilter action={base} className={FILTER}>
          <input type="hidden" name="tab" value="ops" />
          {box(d.searchPh.employee)}
          {periodBox}
        </LiveFilter>
        {rows.length ? (
          <>
          <Table head={[d.employee, ...OPS_COUNTS.map((f) => d.ops.kpi[f]), d.ops.kpi.errors, d.ops.kpi.onTime]}>
            {rows.map((r) => <tr key={r.id}><td className="whitespace-nowrap"><Link href={`${base}/${r.id}`} className="text-ink hover:text-primary">{r.name}</Link></td>{cells(r.kpi)}</tr>)}
            <tr className="bg-bg/60 text-ink"><td>{d.total}</td>{cells(total)}</tr>
          </Table>
          {pager(shown, { tab: 'ops', period: keepPeriod })}
          </>
        ) : q && all.length ? none : <div className="p-5 sm:p-6"><EmptyState title={d.ops.emptyTeam} icon="user" /></div>}
      </Card>
    );
  } else if (tab === 'mine') {
    const kpi = await myKpis(me.id, periodRange(period));
    body = (
      <Card pad={false}>
        <LiveFilter action={base} className={FILTER}>{periodBox}</LiveFilter>
        <div className="p-5 sm:p-6"><KpiTiles d={d} kpi={kpi} /></div>
      </Card>
    );
  } else if (tab === 'commission') {
    // The sales manager may open the commission of a sales employee; everyone else only their own.
    const staff = lead ? await perfRepo.salesStaff() : [];
    const who = staff.find((u) => u.id === sp.staff) ?? { id: me.id, name: me.name, commissionRate: me.commissionRate };
    const others = staff.filter((u) => u.id !== me.id);
    const { rows: all, totals } = await commissionFor([who], monthRange(month)!);
    const shown = pageSlice(searchRows(all, q, (r) => [r.orderNo, r.customer]), page);
    const rows = shown.rows;
    const dash = <span className="text-muted">—</span>;
    body = (
      <Card pad={false}>
        <LiveFilter action={base} className={FILTER}>
          <input type="hidden" name="tab" value="commission" />
          {box(d.searchPh.orders)}
          {monthBox(d.month)}
          {lead && others.length > 0 && (
            <label className={BOX}>
              <span className="text-xs text-muted">{d.employee}</span>
              <Select name="staff" defaultValue={who.id === me.id ? '' : who.id}>
                <option value="">{me.name}</option>
                {others.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </Select>
            </label>
          )}
          <p className="ms-auto text-sm text-muted">{d.rate}: <bdi dir="ltr" className="text-ink">{Number(who.commissionRate)}%</bdi></p>
        </LiveFilter>
        {rows.length ? (
          <>
          <Table head={[d.col.order, d.col.customer, d.col.completed, d.col.invoice, d.col.cost, d.col.net, d.commission]}>
            {rows.map((r) => (
              <tr key={r.orderId}>
                <td><Link href={`/${locale}/staff/orders/${r.orderId}`} className="text-ink hover:text-primary"><bdi dir="ltr">{r.orderNo}</bdi></Link></td>
                <td>{r.customer}</td>
                <td className="whitespace-nowrap">{fmtDate(r.completedAt, locale)}</td>
                <td>
                  {r.invoiceTotal === null || !r.currency ? <span className="text-muted">{d.noInvoice}</span> : (
                    <span className="flex flex-wrap items-center gap-2"><Money amount={r.invoiceTotal} currency={r.currency} />{!r.paid && <Badge>{d.unpaid}</Badge>}</span>
                  )}
                </td>
                <td>{r.cost === null ? <Badge tone="warning">{d.noCost}</Badge> : <Money amount={r.cost} currency={r.currency ?? ''} />}</td>
                <td>{r.net === null || !r.currency ? dash : <Money amount={r.net} currency={r.currency} className={r.net < 0 ? 'text-accent-text' : undefined} />}</td>
                <td>{r.currency ? <Money amount={r.commission} currency={r.currency} className="text-ink" /> : dash}</td>
              </tr>
            ))}
            {Object.entries(totals).sort(([a], [b]) => a.localeCompare(b)).map(([c, t]) => (
              <tr key={c} className="bg-bg/60 text-ink">
                <td colSpan={3}>{d.total} <bdi dir="ltr">{c}</bdi></td>
                <td><Money amount={t.invoice} currency={c} /></td>
                <td><Money amount={t.cost} currency={c} /></td>
                <td><Money amount={t.net} currency={c} /></td>
                <td><Money amount={t.commission} currency={c} /></td>
              </tr>
            ))}
          </Table>
          {pager(shown, { tab: 'commission', month: month !== months[0] && month, staff: who.id !== me.id && who.id })}
          </>
        ) : q && all.length ? none : <div className="p-5 sm:p-6"><EmptyState title={d.emptyCommission} icon="cash" /></div>}
      </Card>
    );
  } else {
    const { rows: all, total } = await teamPerformance(periodRange(period), monthRange(month)!);
    const shown = pageSlice(searchRows(all, q, (r) => [r.name]), page);
    const rows = shown.rows;
    const commissionHref = (id: string) => `${base}?tab=commission${month === months[0] ? '' : `&month=${month}`}${id === me.id ? '' : `&staff=${id}`}`;
    body = (
      <Card pad={false}>
        <LiveFilter action={base} className={FILTER}>
          <input type="hidden" name="tab" value="team" />
          {box(d.searchPh.employee)}
          {periodBox}
          {monthBox(d.commissionMonth)}
        </LiveFilter>
        {rows.length ? (
          <>
          <Table head={[d.employee, ...KPI_COUNTS.map((f) => d.kpi[f]), d.kpi.sales, d.commission]}>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap"><Link href={`${base}/${r.id}`} className="text-ink hover:text-primary">{r.name}</Link></td>
                {KPI_COUNTS.map((f) => <td key={f} className="tabular-nums">{r.kpi[f]}</td>)}
                <td><SumList sums={r.kpi.sales} /></td>
                <td><Link href={commissionHref(r.id)} className="block hover:text-primary"><SumList sums={r.commission} /></Link></td>
              </tr>
            ))}
            <tr className="bg-bg/60 text-ink">
              <td>{d.total}</td>
              {KPI_COUNTS.map((f) => <td key={f} className="tabular-nums">{total.kpi[f]}</td>)}
              <td><SumList sums={total.kpi.sales} /></td>
              <td><SumList sums={total.commission} /></td>
            </tr>
          </Table>
          {pager(shown, { tab: 'team', period: keepPeriod, month: month !== months[0] && month })}
          </>
        ) : q && all.length ? none : <div className="p-5 sm:p-6"><EmptyState title={d.emptyTeam} icon="user" /></div>}
      </Card>
    );
  }

  return (
    <>
      <PageHead title={tab === 'myOps' ? d.ops.title : d.title} />
      <div className="flex flex-col gap-5">
        {tab !== 'myOps' && <TabLinks tabs={tabs} />}
        {body}
      </div>
    </>
  );
}
