import { ActionForm } from '@/ui/toast';
import Link from '@/ui/link';
import { redirect } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { fill, getDict } from '@/lib/i18n';
import { lastPage, PAGE_SIZE, pageNo } from '@/lib/paging';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff, runsOps } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { dict } from '@/modules/warehouse/i18n';
import { waybillDict } from '@/modules/warehouse/waybill-i18n';
import { opsDict } from '@/modules/warehouse/ops-i18n';
import { opsRepo } from '@/modules/warehouse/ops-repo';
import { warehouseRepo } from '@/modules/warehouse/repo';
import { CBM_STATES, GOODS_MATCH, parseCheck, PERMITS, RECEIPT_STATUSES, UNSET } from '@/modules/warehouse/schema';
import { receiptBulkStatusAction, setReceiptStatusAction } from '@/modules/warehouse/staff-actions';
import { Bulk, RowActions, RowCheck, SelectAll } from '@/ui/table-kit';
import { CheckBadges, n3, PhotoStrip, ReceiptStatus } from '@/modules/warehouse/views';
import { searchQ } from '@/lib/search';
import { Badge, ButtonLink, Card, EmptyState, PageHead, SearchBox, Select, TabLinks, Table } from '@/ui';

const SIZE = PAGE_SIZE;
const rowBtn = 'rounded-xs bg-bg px-3 py-1.5 text-xs text-primary hover:bg-tint';

export default async function StaffWarehousePage({ params, searchParams }: {
  params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; tab?: string; q?: string; page?: string; match?: string; permits?: string; cbm?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale, ['ops', 'finance']);
  const write = runsOps(me.role); // the accountant views only: no recording, no status change
  const t = dict(locale);
  const o = opsDict(locale);
  const w = waybillDict(locale);
  const s = t.staff;
  const c = t.check;
  const sd = staffDict(locale);
  // ?tab= views beside the status tabs: ready to ship (receipts), incomplete goods (orders), consolidation batches
  const tab = (['waybill', 'ready', 'incomplete', 'batches'] as const).find((x) => x === sp.tab);
  const status = !tab && (RECEIPT_STATUSES as readonly string[]).includes(sp.status ?? '') ? sp.status : undefined;
  const listing = tab !== 'incomplete' && tab !== 'batches';
  const q = searchQ(sp.q); // one search box for whichever list the tab shows
  const check = parseCheck(sp); // match / permits / volume filters of the receipts list
  const filtered = !!(check.match || check.permits || check.cbm);
  const page = pageNo(sp.page); // one ?page= for whichever list the tab shows

  const [{ rows, total }, counts, waybillN, readyN, incompleteN, incomplete, batchesN, batches] = await Promise.all([
    listing ? warehouseRepo.staffList({ status, ready: tab === 'ready', waybill: tab === 'waybill', ...check, q, page, size: SIZE }) : Promise.resolve({ rows: [], total: 0 }),
    warehouseRepo.statusCounts(),
    warehouseRepo.waybillCount(),
    warehouseRepo.readyCount(),
    opsRepo.incompleteCount(),
    tab === 'incomplete' ? opsRepo.incomplete(SIZE, (page - 1) * SIZE, q) : Promise.resolve([]),
    opsRepo.batchesCount({ status: 'open' }),
    tab === 'batches' ? opsRepo.batches({ status: 'open', limit: SIZE, offset: (page - 1) * SIZE, q }) : Promise.resolve([]),
  ]);
  // the tab counts are of the whole lists; with a search the list under the tab has its own total
  const incompleteFound = q && tab === 'incomplete' ? await opsRepo.incompleteCount(q) : incompleteN;
  const batchesFound = q && tab === 'batches' ? await opsRepo.batchesCount({ status: 'open', q }) : batchesN;
  const photos = await warehouseRepo.photos(rows.map((x) => x.r.id));
  const typeLabel = getDict(locale).orders.tabs as Record<string, string>;
  const base = `/${locale}/staff/warehouse`;
  const href = (p: Record<string, string | number | undefined>) => {
    const u = new URLSearchParams(Object.entries({ status, tab, q, ...check, ...p })
      .filter(([k, v]) => v !== undefined && v !== '' && !(k === 'page' && String(v) === '1')).map(([k, v]) => [k, String(v)]));
    const x = u.toString();
    return x ? `${base}?${x}` : base;
  };
  // a page past the end (the list shrank, or a typed number) goes to the last page
  const shown = tab === 'incomplete' ? [incomplete.length, incompleteFound] : tab === 'batches' ? [batches.length, batchesFound] : [rows.length, total];
  if (!shown[0] && shown[1] > 0 && page > 1) redirect(href({ page: lastPage(shown[1], SIZE) }));
  const pager = (n: number) => <Pager d={sd} page={page} total={n} size={SIZE} href={(p) => href({ page: p })} />;
  const search = (placeholder: string) => <SearchBox action={base} q={q} placeholder={placeholder} clearLabel={sd.search.clear} keep={{ status, tab, ...check }} />;
  const none = <div className="p-5 sm:p-6"><EmptyState icon="search" title={sd.search.none} /></div>;
  const n = (k?: string) => counts.filter((c) => !k || c.status === k).reduce((a, c) => a + c.n, 0);

  return (
    <>
      <PageHead title={s.title} action={write && <ButtonLink href={`${base}/new`} variant="accent" icon="plus">{s.record}</ButtonLink>} />
      <div className="flex flex-col gap-5">
        <TabLinks tabs={[
          { href: href({ status: undefined, tab: undefined, page: undefined }), label: s.all, active: !status && !tab, count: n() },
          ...RECEIPT_STATUSES.map((k) => ({ href: href({ status: k, tab: undefined, page: undefined }), label: t.status[k], active: status === k, count: n(k) })),
          { href: href({ status: undefined, tab: 'waybill', page: undefined }), label: w.tab, active: tab === 'waybill', count: waybillN },
          { href: href({ status: undefined, tab: 'ready', page: undefined }), label: o.tabs.ready, active: tab === 'ready', count: readyN },
          { href: href({ status: undefined, tab: 'incomplete', page: undefined }), label: o.tabs.incomplete, active: tab === 'incomplete', count: incompleteN },
          { href: href({ status: undefined, tab: 'batches', page: undefined }), label: o.tabs.batches, active: tab === 'batches', count: batchesN },
        ]} />

        {tab === 'incomplete' && (
          <Card pad={false}>
            {search(o.searchPh.incomplete)}
            {incomplete.length ? (
              <>
              <Table head={[o.col.order, o.col.customer, o.match.cartons, o.match.items, o.match.acceptedAt, '']}>
                {incomplete.map((x) => (
                  <tr key={x.orderId}>
                    <td className="whitespace-nowrap">
                      <Link href={`/${locale}/staff/orders/${x.orderId}`} className="text-primary hover:text-accent-text"><bdi dir="ltr">{x.orderNo}</bdi></Link>
                      <span className="block text-xs text-muted">{typeLabel[x.type] ?? x.type}</span>
                    </td>
                    <td className="min-w-40">
                      <Link href={`${base}/statement/${x.customerId}`} className="block text-ink hover:text-primary">{x.fullName}</Link>
                      <span className="block text-xs text-muted"><bdi dir="ltr">{x.accountCode}</bdi></span>
                    </td>
                    <td className="whitespace-nowrap tabular-nums" dir="ltr">{x.expCartons > 0 ? `${x.recCartons} / ${x.expCartons}` : '—'}</td>
                    <td className="whitespace-nowrap tabular-nums" dir="ltr">{x.expQty > 0 ? `${x.recQty} / ${x.expQty}` : '—'}</td>
                    <td className="whitespace-nowrap">{fmtDate(x.acceptedAt, locale)}</td>
                    <td><Badge tone={x.reason === 'late' ? 'warning' : 'accent'}>{o.match[x.reason]}</Badge></td>
                  </tr>
                ))}
              </Table>
              {pager(incompleteFound)}
              </>
            ) : q ? none : <div className="p-5 sm:p-6"><EmptyState icon="warehouse" title={o.match.empty} /></div>}
          </Card>
        )}

        {tab === 'batches' && (
          <Card pad={false}>
            {search(o.searchPh.batches)}
            {batches.length ? (
              <>
              <Table head={[o.batch, o.col.customer, s.colSize, s.colReceipt, o.col.date]}>
                {batches.map(({ b, fullName, accountCode, receipts }) => (
                  <tr key={b.id}>
                    <td className="whitespace-nowrap">
                      <Link href={`${base}/statement/${b.customerId}`} className="text-primary hover:text-accent-text"><bdi dir="ltr">{b.batchNo}</bdi></Link>
                      {b.note && <span className="block max-w-xs truncate text-xs text-muted">{b.note}</span>}
                    </td>
                    <td className="min-w-40">
                      <span className="block text-ink">{fullName}</span>
                      <span className="block text-xs text-muted"><bdi dir="ltr">{accountCode}</bdi></span>
                    </td>
                    <td className="whitespace-nowrap tabular-nums" dir="ltr">{b.totalCartons} · {n3(b.totalWeightKg)} kg · {n3(b.totalCbm)} m³</td>
                    <td className="whitespace-nowrap">{fill(o.receiptsN, { n: receipts.length })}</td>
                    <td className="whitespace-nowrap">{fmtDate(b.createdAt, locale)}</td>
                  </tr>
                ))}
              </Table>
              {pager(batchesFound)}
              </>
            ) : q ? none : <div className="p-5 sm:p-6"><EmptyState icon="warehouse" title={o.noBatches} /></div>}
          </Card>
        )}

        {listing && (

        <Card pad={false}>
          <SearchBox action={base} q={q} placeholder={s.search} clearLabel={sd.search.clear} keep={{ status, tab }} className="border-b border-line p-5 sm:flex-wrap sm:p-6">
            <Select name="match" defaultValue={check.match ?? ''} aria-label={c.matchLabel} className="text-sm sm:w-44">
              <option value="">{c.allMatch}</option>
              {GOODS_MATCH.map((k) => <option key={k} value={k}>{c.match[k]}</option>)}
              <option value={UNSET}>{c.unsetMatch}</option>
            </Select>
            <Select name="permits" defaultValue={check.permits ?? ''} aria-label={c.permitsLabel} className="text-sm sm:w-44">
              <option value="">{c.allPermits}</option>
              {PERMITS.map((k) => <option key={k} value={k}>{c.permits[k]}</option>)}
              <option value={UNSET}>{c.unsetPermits}</option>
            </Select>
            <Select name="cbm" defaultValue={check.cbm ?? ''} aria-label="CBM" className="text-sm sm:w-44">
              <option value="">{c.allCbm}</option>
              {CBM_STATES.map((k) => <option key={k} value={k}>{c.cbm[k]}</option>)}
            </Select>
          </SearchBox>
          {rows.length ? (
            <Bulk ids={write ? rows.map((x) => x.r.id) : []} locale={locale} actions={[
              // a reserved receipt: shipped, or back in stock (the row buttons, for many at once)
              { key: 'shipped', label: s.markShipped, icon: 'truck', action: receiptBulkStatusAction, extra: { to: 'shipped' } },
              { key: 'release', label: s.release, icon: 'warehouse', action: receiptBulkStatusAction, extra: { to: 'in_stock' } },
            ]}>
            <Table head={[...(write ? [<SelectAll key="all" />] : []), s.colReceipt, s.colCustomer, s.colGoods, s.colStatus, '']}>
              {rows.map(({ r, accountCode, fullName, companyName, orderNo, forOrderNo, expectedCbm, receivedCbm }) => (
                <tr key={r.id}>
                  {write && <td className="w-10"><RowCheck id={r.id} label={r.receiptNo} /></td>}
                  <td className="whitespace-nowrap">
                    <Link href={`${base}/${r.id}`} className="block text-primary hover:text-accent-text"><bdi dir="ltr">{r.receiptNo}</bdi></Link>
                    <span className="block text-xs text-muted">{fmtDate(r.receivedAt, locale)}</span>
                  </td>
                  <td className="min-w-40">
                    <Link href={`${base}/statement/${r.customerId}`} className="block text-ink hover:text-primary">{fullName}</Link>
                    <span className="block text-xs text-muted"><bdi dir="ltr">{accountCode}</bdi>{companyName && <> · <bdi>{companyName}</bdi></>}</span>
                  </td>
                  <td className="min-w-40">
                    <span className="block text-ink">{r.supplierName ? <bdi>{r.supplierName}</bdi> : '—'}</span>
                    {r.description && <span className="block max-w-xs truncate text-xs text-muted">{r.description}</span>}
                    <span className="block text-xs whitespace-nowrap text-muted tabular-nums">{s.cartonsShort}: {r.cartons} · <bdi dir="ltr">{n3(r.weightKg)} kg · {n3(r.cbm)} m³</bdi></span>
                    {r.condition !== 'ok' && <span className="block text-xs text-accent-text">{t.condition[r.condition]}</span>}
                    <div className="mt-2"><PhotoStrip photos={photos.filter((p) => p.refId === r.id).slice(0, 4)} /></div>
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-1.5">
                      <ReceiptStatus status={r.status} locale={locale} />
                      <CheckBadges r={r} expected={expectedCbm} received={receivedCbm} locale={locale} />
                      {!r.waybillSentAt && r.status !== 'shipped' && !r.waybillAt && <Badge tone="warning">{w.needs}</Badge>}
                      {!r.waybillSentAt && r.status !== 'shipped' && !photos.some((p) => p.refId === r.id) && <Badge tone="warning">{w.needsPhotos}</Badge>}
                      {r.readyAt && r.status !== 'shipped' && <Badge tone="success">{o.ready}</Badge>}
                    </div>
                    <div className="mt-1.5 text-xs">
                    {r.orderId && orderNo ? <Link href={`/${locale}/staff/orders/${r.orderId}`} className="text-primary hover:text-accent-text"><bdi dir="ltr">{orderNo}</bdi></Link>
                      : r.forOrderId && forOrderNo ? <Link href={`/${locale}/staff/orders/${r.forOrderId}`} className="text-primary hover:text-accent-text"><bdi dir="ltr">{forOrderNo}</bdi></Link> : null}
                    </div>
                  </td>
                  <td className="whitespace-nowrap">
                    <div className="flex w-max max-w-44 flex-wrap items-center gap-2">
                      <RowActions locale={locale} view={`${base}/${r.id}`} />
                      {write && r.status === 'in_stock' && <Link href={`${base}/statement/${r.customerId}`} className={rowBtn}>{s.prepare}</Link>}
                      {write && r.status === 'reserved' && (['shipped', 'in_stock'] as const).map((to) => (
                          <ActionForm key={to} action={setReceiptStatusAction}>
                            <input type="hidden" name="locale" value={locale} />
                            <input type="hidden" name="id" value={r.id} />
                            <input type="hidden" name="to" value={to} />
                            <button className={rowBtn}>{to === 'shipped' ? s.markShipped : s.release}</button>
                          </ActionForm>
                        ))}
                    </div>
                  </td>
                </tr>
              ))}
            </Table>
            </Bulk>
          ) : q || filtered ? none : <div className="p-5 sm:p-6"><EmptyState icon="warehouse" title={s.empty} sub={s.emptySub} /></div>}
          {pager(total)}
        </Card>
        )}
      </div>
    </>
  );
}
