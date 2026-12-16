import Link from '@/ui/link';
import { redirect } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { lastPage, pageHref, pageNo, pageSlice, PAGE_SIZE } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { EntryStatus, Usd } from '@/modules/finance/components';
import { entryBulkAction } from '@/modules/finance/actions';
import { bulkText } from '@/modules/staff/bulk-i18n';
import { Bulk, RowActions, RowCheck, SelectAll } from '@/ui/table-kit';
import { ksaDay } from '@/modules/finance/fx';
import { CostForm } from '@/modules/finance/forms';
import { dict } from '@/modules/finance/i18n';
import { financeRepo } from '@/modules/finance/repo';
import { costsOverview, ensureDefaultCategories, formRates } from '@/modules/finance/service';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { ButtonLink, Card, EmptyState, LiveFilter, Money, PageHead, SearchInput, Table } from '@/ui';

const num = (n: number, d = 2) => n.toLocaleString('en-US', { maximumFractionDigits: d });

/** Accountant: costs per container (shipping line, clearance, transport, port…) and how they divide between its customers. */
export default async function FinanceCostsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; new?: string; container?: string; page?: string; op?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['finance']);
  const t = dict(locale);
  const c = t.costs;
  const q = searchQ(sp.q); // one box: containers by number / shipping line, order costs by entry, order or customer
  const adding = sp.new === '1';
  if (adding) await ensureDefaultCategories(); // a cost takes the default category of its type
  const op = pageNo(sp.op);
  const [all, { rows: orderCosts, total: orderCostsTotal }, options, accounts, rates] = await Promise.all([
    costsOverview(q), financeRepo.orderCostEntries(op, PAGE_SIZE, q),
    adding ? financeRepo.containerOptions() : Promise.resolve([]), adding ? financeRepo.cashAccounts() : Promise.resolve([]), adding ? formRates() : Promise.resolve({}),
  ]);
  const base = `/${locale}/staff/finance/costs`;
  const pg = pageSlice(all, pageNo(sp.page));
  const list = pg.rows;
  const pageLink = pageHref(base, { q, op: op > 1 ? op : undefined });
  const ordersLink = pageHref(base, { q, page: pg.page > 1 ? pg.page : undefined }, 'op');
  // a page of order costs past the end goes to its last page
  if (!adding && !orderCosts.length && orderCostsTotal > 0 && op > 1) redirect(ordersLink(lastPage(orderCostsTotal)));
  const sd = staffDict(locale);
  const entryHref = (id: string) => `/${locale}/staff/finance/entries/${id}`;
  const b = bulkText(locale);
  // view the cost entry; delete one not yet approved (deleteEntry refuses approved ones and closed months)
  const icons = (e: { id: string; status: string }) => (
    <RowActions locale={locale} view={entryHref(e.id)} del={e.status !== 'approved' ? { action: entryBulkAction, id: e.id, extra: { cmd: 'delete' }, confirm: b.confirmDelete } : undefined} />
  );

  return (
    <>
      <PageHead label={t.label} title={c.title} sub={c.sub}
        action={adding ? undefined : <ButtonLink href={`${base}?new=1`} variant="accent" icon="plus">{c.add}</ButtonLink>} />

      {adding && (
        <Card label={t.label} title={c.add} className="mb-6" action={<Link href={base} className="text-sm text-muted hover:text-primary">{t.close}</Link>}>
          <CostForm locale={locale} containers={options} accounts={accounts} rates={rates} today={ksaDay()} containerId={sp.container} />
        </Card>
      )}

      <Card title={c.containers} className="mb-6">
        <LiveFilter action={base} className="mb-5 flex flex-wrap items-center gap-2" clear={false}>
          <SearchInput q={q} placeholder={c.searchHint} clearLabel={sd.search.clear} className="[&>input]:h-10 [&>input]:text-sm w-full sm:w-96" />
        </LiveFilter>
        {!list.length ? (q ? <EmptyState icon="search" title={sd.search.none} /> : <EmptyState icon="container" title={c.empty} />) : (
          <div className="flex flex-col gap-3">
            {list.map((k) => (
              <details key={k.id} className="rounded-xs bg-bg" open={list.length === 1}>
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 p-4">
                  <span className="flex flex-col gap-1">
                    <bdi dir="ltr" className="text-base text-ink">{k.number}</bdi>
                    <span className="text-xs text-muted">{[k.carrier, k.type, k.departureOn ? fmtDate(k.departureOn, locale) : null].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
                    <span className="text-body">{c.approved}: <Usd amount={k.approvedUsd} /></span>
                    {k.pendingUsd > 0 && <span className="text-body">{c.pending}: <Money amount={k.pendingUsd} currency="USD" className="text-warning" /></span>}
                    <span className="text-primary">{c.showCosts}</span>
                  </span>
                </summary>
                <div className="flex flex-col gap-5 border-t border-line bg-white p-4">
                  {!k.entries.length ? <p className="text-sm text-body">{c.noCosts}</p> : (
                    <Table head={[c.colEntry, c.colType, t.day, t.amount, t.valueUsd, t.statusLabel, '']}>
                      {k.entries.map((e) => (
                        <tr key={e.id}>
                          <td className="whitespace-nowrap"><Link href={entryHref(e.id)} className="text-ink hover:text-primary"><bdi dir="ltr">{e.entryNo}</bdi></Link></td>
                          <td className="text-body">{e.costType ? (t.costType[e.costType] ?? e.costType) : '—'}</td>
                          <td className="whitespace-nowrap text-body">{fmtDate(e.day, locale)}</td>
                          <td><Money amount={e.amount} currency={e.currency} className="text-body" /></td>
                          <td><Usd amount={Number(e.amountUsd)} /></td>
                          <td><EntryStatus status={e.status} t={t} /></td>
                          <td className="w-20">{icons(e)}</td>
                        </tr>
                      ))}
                    </Table>
                  )}
                  <div>
                    <p className="mb-1 text-base text-ink">{c.split}</p>
                    {!k.split.length ? <p className="text-sm text-body">{c.splitEmpty}</p> : (
                      <>
                        <p className="mb-2 text-xs text-muted">{c.basis[k.basis]} · {t.total}: <bdi dir="ltr">{num(k.sharedUsd)} USD</bdi></p>
                        <Table head={[c.colCustomer, c.colOrder, c.colLoad, c.colShare, c.colCost]}>
                          {k.split.map((r) => (
                            <tr key={r.orderId}>
                              <td className="text-ink">{r.customer}<span className="block text-xs text-muted"><bdi dir="ltr">{r.accountCode}</bdi></span></td>
                              <td className="whitespace-nowrap"><Link href={`/${locale}/staff/finance/profit/${r.orderId}`} className="text-body hover:text-primary"><bdi dir="ltr">{r.orderNo}</bdi></Link></td>
                              <td className="whitespace-nowrap text-body"><bdi dir="ltr">{num(r.cbm, 3)} CBM · {num(r.weightKg)} kg</bdi></td>
                              <td className="tabular-nums text-body"><bdi dir="ltr">{num(r.share * 100, 1)}%</bdi></td>
                              <td><Usd amount={r.costUsd} /></td>
                            </tr>
                          ))}
                        </Table>
                      </>
                    )}
                  </div>
                  <div><ButtonLink href={`${base}?new=1&container=${k.id}`} size="sm" variant="outline" icon="plus">{c.add}</ButtonLink></div>
                </div>
              </details>
            ))}
          </div>
        )}
        <div className="-mx-5 -mb-5 mt-5 sm:-mx-6 sm:-mb-6"><Pager d={sd} page={pg.page} total={pg.total} size={PAGE_SIZE} href={pageLink} /></div>
      </Card>

      <Card title={c.orderCosts} pad={false}>
        {!orderCosts.length ? <div className="p-5 pt-0 sm:p-6 sm:pt-0">{q ? <EmptyState icon="search" title={sd.search.none} /> : <EmptyState icon="document" title={c.orderCostsEmpty} />}</div> : (
          <Bulk ids={orderCosts.map((e) => e.id)} locale={locale} actions={[
            { key: 'delete', label: b.del, icon: 'trash', action: entryBulkAction, extra: { cmd: 'delete' }, danger: true, confirm: b.confirmDelete },
          ]}>
          <Table head={[<SelectAll key="all" />, c.colEntry, c.colOrder, c.colCustomer, c.colType, t.day, t.amount, t.valueUsd, t.statusLabel, '']}>
            {orderCosts.map((e) => (
              <tr key={e.id}>
                <td className="w-10"><RowCheck id={e.id} label={e.entryNo} /></td>
                <td className="whitespace-nowrap"><Link href={entryHref(e.id)} className="text-ink hover:text-primary"><bdi dir="ltr">{e.entryNo}</bdi></Link></td>
                <td className="whitespace-nowrap"><Link href={`/${locale}/staff/finance/profit/${e.orderId}`} className="text-body hover:text-primary"><bdi dir="ltr">{e.orderNo}</bdi></Link></td>
                <td className="text-body">{e.customer}</td>
                <td className="text-body">{e.costType ? (t.costType[e.costType] ?? e.costType) : '—'}</td>
                <td className="whitespace-nowrap text-body">{fmtDate(e.day, locale)}</td>
                <td><Money amount={e.amount} currency={e.currency} className="text-body" /></td>
                <td><Usd amount={Number(e.amountUsd)} /></td>
                <td><EntryStatus status={e.status} t={t} /></td>
                <td className="w-20">{icons(e)}</td>
              </tr>
            ))}
          </Table>
          </Bulk>
        )}
        <Pager d={sd} page={op} total={orderCostsTotal} size={PAGE_SIZE} href={ordersLink} />
      </Card>
    </>
  );
}
