import Link from '@/ui/link';
import { ActionForm } from '@/ui/toast';
import { notFound, redirect } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { fill } from '@/lib/i18n';
import { lastPage, PAGE_SIZE, pageHref, pageNo } from '@/lib/paging';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff, runsOps } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { dict } from '@/modules/warehouse/i18n';
import { dissolveBatchAction } from '@/modules/warehouse/ops-actions';
import { BatchShipForm, StatementTable } from '@/modules/warehouse/ops-components';
import { opsDict } from '@/modules/warehouse/ops-i18n';
import { opsRepo } from '@/modules/warehouse/ops-repo';
import { warehouseRepo } from '@/modules/warehouse/repo';
import { n3 } from '@/modules/warehouse/views';
import { Badge, ButtonLink, Card, EmptyState, PageHead } from '@/ui';

/** Customer goods statement: everything of one customer still in the China warehouse, with readiness and consolidation. */
export default async function StatementPage({ params, searchParams }: { params: Promise<{ locale: string; customerId: string }>; searchParams: Promise<{ bp?: string }> }) {
  const { locale, customerId } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale, ['ops', 'finance']);
  const write = runsOps(me.role); // the accountant views only: no ready mark, consolidation or batch change
  if (!/^[0-9a-f-]{36}$/i.test(customerId)) notFound();
  const c = await warehouseRepo.customer(customerId);
  if (!c) notFound();
  const t = dict(locale);
  const d = opsDict(locale);
  const base = `/${locale}/staff/warehouse`;
  // The receipts are a selection list: all of them are loaded and the table pages them in the browser (20 at a time),
  // so ticks survive a page change and more than one page can be marked or consolidated at once. The batches are paged with ?bp=.
  const bp = pageNo(sp.bp);
  const [rows, tot, batches, batchesN, shipments] = await Promise.all([
    opsRepo.statement(c.id), opsRepo.statementTotals(c.id),
    opsRepo.batches({ customerId: c.id, limit: PAGE_SIZE, offset: (bp - 1) * PAGE_SIZE }), opsRepo.batchesCount({ customerId: c.id }),
    write ? opsRepo.openShipments(c.id) : [],
  ]);
  const here = `${base}/statement/${c.id}`;
  const bHref = pageHref(here, {}, 'bp');
  // a page past the end (the list shrank, or a typed number) goes to the last page
  if (!batches.length && batchesN > 0 && bp > 1) redirect(bHref(lastPage(batchesN)));
  const sd = staffDict(locale);

  return (
    <>
      <PageHead back={{ href: write ? `${base}?for=${c.id}` : base, label: d.back }} label={c.accountCode} title={c.fullName} sub={d.statement}
        action={<ButtonLink href={`${base}/statement/${c.id}/print`} target="_blank" variant="outline" size="sm" icon="download">{d.print}</ButtonLink>} />
      <div className="flex flex-col gap-5">
        <Card pad={false}>
          {rows.length ? (
            <>
            <StatementTable locale={locale} customerId={c.id} readOnly={!write} pager={sd.pager} size={PAGE_SIZE}
              totals={{ cartons: tot.cartons.toLocaleString('en-US'), kg: n3(tot.kg), cbm: n3(tot.cbm) }}
              rows={rows.map(({ r, orderNo, forOrderNo, readyByName, batchNo }) => ({
                id: r.id, receiptNo: r.receiptNo, date: fmtDate(r.receivedAt, locale), description: [r.supplierName, r.description].filter(Boolean).join(' · '),
                cartons: r.cartons, kg: n3(r.weightKg), cbm: n3(r.cbm), condition: t.condition[r.condition] ?? r.condition, conditionFlag: r.condition !== 'ok',
                orderNo: forOrderNo ?? orderNo, batchNo, href: `${base}/${r.id}`,
                ready: r.readyAt
                  ? <span className="flex flex-col gap-0.5"><Badge tone="success">{d.ready}</Badge><span className="text-xs text-muted">{fmtDate(r.readyAt, locale)}{readyByName && <> · {readyByName}</>}</span></span>
                  : <span className="text-muted">{d.notReady}</span>,
              }))} />
            </>
          ) : <div className="p-5 sm:p-6"><EmptyState icon="warehouse" title={d.emptyStatement} /></div>}
        </Card>

        {batches.length > 0 && (
          <Card title={d.tabs.batches} pad={false}>
            <ul className="flex flex-col gap-3 px-5 pb-5 sm:px-6 sm:pb-6">
              {batches.map(({ b, receipts, createdByName, shipmentTrackingNo }) => (
                <li key={b.id} className="flex flex-col gap-3 rounded-xs bg-bg p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[15px] text-ink"><bdi dir="ltr">{b.batchNo}</bdi></span>
                      <Badge tone={b.status === 'open' ? 'primary' : 'success'}>{d.batchStatus[b.status] ?? b.status}</Badge>
                    </div>
                    <span className="text-xs text-muted">{fmtDate(b.createdAt, locale)}{createdByName && <> · {createdByName}</>}</span>
                  </div>
                  <p className="text-sm tabular-nums text-ink" dir="ltr">{b.totalCartons} · {n3(b.totalWeightKg)} kg · {n3(b.totalCbm)} m³</p>
                  <p className="text-sm text-body">{fill(d.receiptsN, { n: receipts.length })}: <bdi dir="ltr">{receipts.map((x) => x.receiptNo).join(', ')}</bdi></p>
                  {b.note && <p className="text-xs leading-relaxed text-muted">{b.note}</p>}
                  {b.shipmentId != null && shipmentTrackingNo && (
                    <p className="text-sm text-body">{d.shipment}: <Link href={`/${locale}/staff/shipments/${b.shipmentId}`} className="text-primary hover:text-accent-text"><bdi dir="ltr">{shipmentTrackingNo}</bdi></Link></p>
                  )}
                  {write && b.status === 'open' && <BatchShipForm locale={locale} batchId={b.id} shipments={shipments} />}
                  {write && b.status === 'open' && (
                    <ActionForm action={dissolveBatchAction}>
                      <input type="hidden" name="locale" value={locale} />
                      <input type="hidden" name="id" value={b.id} />
                      <button className="rounded-xs bg-white px-3 py-2 text-xs text-accent-text hover:bg-tint">{d.dissolve}</button>
                    </ActionForm>
                  )}
                </li>
              ))}
            </ul>
            <Pager d={sd} page={bp} total={batchesN} size={PAGE_SIZE} href={bHref} />
          </Card>
        )}
      </div>
    </>
  );
}
