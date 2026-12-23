import Link from '@/ui/link';
import { notFound } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { getDict } from '@/lib/i18n';
import { PAGE_SIZE, pageHref, pageNo, pageSlice } from '@/lib/paging';
import { ksaDay } from '@/modules/crm/dates';
import { waybillDict } from '@/modules/warehouse/waybill-i18n';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff, runsOps } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { dict } from '@/modules/warehouse/i18n';
import { reviewedVolume } from '@/modules/warehouse/cbm-review';
import { cbmState } from '@/modules/warehouse/repo';
import { AddPhotosForm, VolumeForm, CheckForm, ConditionForm, LinesForm, ReceiptOrderForm, WaybillForm, type LineRow } from '@/modules/warehouse/ops-components';
import { opsDict } from '@/modules/warehouse/ops-i18n';
import { opsRepo } from '@/modules/warehouse/ops-repo';
import { GoodsMatch, MatchBadge } from '@/modules/warehouse/ops-views';
import { warehouseRepo } from '@/modules/warehouse/repo';
import { PHOTO_KINDS } from '@/modules/warehouse/schema';
import { CheckBadges, n3, PhotoStrip, ReceiptStatus } from '@/modules/warehouse/views';
import { Badge, ButtonLink, Card, InfoGrid, PageHead, Table } from '@/ui';

/** One warehouse receipt for operations: the order it belongs to with expected vs received, condition, item lines, and photos by stage. */
export default async function StaffReceiptPage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ page?: string }> }) {
  const { locale, id } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale, ['ops', 'finance']);
  const write = runsOps(me.role); // the accountant views only: the forms below become plain text
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const x = await opsRepo.receipt(id);
  if (!x) notFound();
  const { r } = x;
  const t = dict(locale);
  const d = opsDict(locale);
  const w = waybillDict(locale);
  const typeLabel = getDict(locale).orders.tabs as Record<string, string>;
  const base = `/${locale}/staff/warehouse`;
  const matchOrderId = r.forOrderId ?? r.orderId;

  const [photos, lines, options, match, items, reviewed] = await Promise.all([
    warehouseRepo.photos([r.id]),
    opsRepo.lines(r.id),
    write ? opsRepo.orderOptions(r.customerId) : [],
    matchOrderId ? opsRepo.orderMatch(matchOrderId) : Promise.resolve(null),
    r.forOrderId ? opsRepo.purchaseItems(r.forOrderId) : Promise.resolve([]),
    matchOrderId ? reviewedVolume(matchOrderId) : undefined,
  ]);
  // the linked order stays selectable even after it is closed
  const orders = options.map((o) => ({ id: o.id, label: `${o.orderNo} · ${typeLabel[o.type] ?? o.type}` }));
  if (r.forOrderId && x.forOrderNo && !orders.some((o) => o.id === r.forOrderId)) orders.unshift({ id: r.forOrderId, label: x.forOrderNo });

  // one row per ordered item (filled from what this receipt already recorded), then the free lines
  const rows: LineRow[] = [
    ...items.map((i) => {
      const l = lines.find((k) => k.purchaseItemId === i.id);
      return { purchaseItemId: i.id, name: i.name, qty: l ? String(l.qty) : '', condition: l?.condition ?? 'ok', note: l?.note ?? '', expected: i.qty };
    }),
    ...lines.filter((l) => !l.purchaseItemId || !items.some((i) => i.id === l.purchaseItemId)).map((l) => ({ name: l.name, qty: String(l.qty), condition: l.condition, note: l.note ?? '' })),
  ];
  // the read-only item table is paged (the lines of one receipt are already in memory); the editing form keeps every line, it is saved as a whole
  const shown = pageSlice(rows, pageNo(sp.page));

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col">
      <PageHead back={{ href: base, label: d.back }} label={d.receipt} title={r.receiptNo}
        action={<ButtonLink href={`${base}/statement/${r.customerId}`} variant="outline" size="sm" icon="document">{d.statementShort}</ButtonLink>} />
      <div className="flex flex-col gap-5">
        <Card action={
          <div className="flex flex-wrap gap-1.5">
            <ReceiptStatus status={r.status} locale={locale} />
            <CheckBadges r={r} expected={match?.expectedCbm ?? null} received={match?.receivedCbm ?? null} locale={locale} />
            {r.readyAt && r.status !== 'shipped' && <Badge tone="success">{d.ready}</Badge>}
            {x.batchNo && <Badge tone="primary"><bdi dir="ltr">{x.batchNo}</bdi></Badge>}
          </div>
        } title={<>{x.fullName} · <bdi dir="ltr">{x.accountCode}</bdi></>}>
          <InfoGrid cols={4} items={[
            { label: t.receivedAt, value: fmtDate(r.receivedAt, locale) },
            { label: t.totals.cartons, value: <span dir="ltr" className="tabular-nums">{r.cartons.toLocaleString('en-US')}</span> },
            { label: t.totals.kg, value: <span dir="ltr" className="tabular-nums">{n3(r.weightKg)}</span> },
            { label: t.totals.cbm, value: <span dir="ltr" className="tabular-nums">{n3(r.cbm)}</span> },
            { label: t.supplier, value: r.supplierName ? <bdi>{r.supplierName}</bdi> : '—' },
            { label: t.tracking, value: r.courierTrackingNo ? <bdi dir="ltr">{r.courierTrackingNo}</bdi> : '—' },
            ...(r.orderId && x.orderNo ? [{ label: t.order, value: <Link href={`/${locale}/staff/orders/${r.orderId}`} className="text-primary hover:text-accent-text"><bdi dir="ltr">{x.orderNo}</bdi></Link> }] : []),
            ...(r.readyAt ? [{ label: d.ready, value: <>{fmtDate(r.readyAt, locale)}{x.readyByName && <> · {x.readyByName}</>}</> }] : []),
          ]} />
          {r.description && <p className="mt-4 text-sm leading-relaxed text-body">{r.description}</p>}
          {r.notes && <p className="mt-2 text-xs leading-relaxed text-muted">{t.notes}: {r.notes}</p>}
        </Card>

        <Card title={w.title} action={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={r.waybillAt ? 'success' : 'warning'}>{r.waybillAt ? w.has : w.needs}</Badge>
            <Badge tone={photos.length ? 'success' : 'warning'}>{photos.length ? w.hasPhotos : w.needsPhotos}</Badge>
            {r.waybillSentAt && <Badge tone="primary">{w.sent}</Badge>}
          </div>
        }>
          <div className="flex flex-col gap-5">
            {write && <WaybillForm locale={locale} receiptId={r.id} v={{ shippingMark: r.shippingMark ?? x.accountCode, mode: r.mode, pieces: r.pieces, contactPhone: r.contactPhone, cartonSizes: r.cartonSizes, receivedOn: ksaDay(r.receivedAt), description: r.description, cartons: r.cartons, weightKg: r.weightKg, cbm: r.cbm }} />}
            {r.waybillAt && <div><ButtonLink href={`${base}/${r.id}/waybill`} variant="outline" size="sm" icon="document">{w.open}</ButtonLink></div>}
          </div>
        </Card>

        <Card title={t.photos}>
          <div className="flex flex-col gap-6">
            {PHOTO_KINDS.map((k) => (
              <div key={k} className="flex flex-col gap-3">
                <h3 className="text-[15px] text-ink">{d.photoKinds[k]}</h3>
                <PhotoStrip photos={photos.filter((p) => p.kind === k)} />
                {write && <AddPhotosForm locale={locale} receiptId={r.id} customerId={r.customerId} kind={k} />}
              </div>
            ))}
          </div>
        </Card>

        <Card title={d.match.title} action={match ? <MatchBadge complete={match.complete} locale={locale} /> : null}>
          <div className="flex flex-col gap-5">
            {write
              ? <ReceiptOrderForm key={r.forOrderId ?? 'none'} locale={locale} receiptId={r.id} orderId={r.forOrderId} orders={orders} disabled={r.status === 'shipped'} />
              : <p className="text-sm text-body">{d.forOrder}: {r.forOrderId && x.forOrderNo ? <Link href={`/${locale}/staff/orders/${r.forOrderId}`} className="text-primary hover:text-accent-text"><bdi dir="ltr">{x.forOrderNo}</bdi></Link> : d.noOrder}</p>}
            {match && <GoodsMatch match={match} locale={locale} />}
          </div>
        </Card>

        <Card title={t.check.volumeTitle}>
          {match?.expectedCbm != null && match.receivedCbm != null ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={match.receivedCbm === match.expectedCbm ? 'success' : 'warning'}>
                  {t.check.cbm[cbmState(match.receivedCbm, match.expectedCbm)]}
                </Badge>
                <bdi dir="ltr">{n3(match.receivedCbm)} / {n3(match.expectedCbm)} m³</bdi>
                {match.receivedCbm !== match.expectedCbm && <bdi dir="ltr">
                  ({match.receivedCbm > match.expectedCbm ? '+' : '−'}{n3(Math.abs(match.receivedCbm - match.expectedCbm))} m³)
                </bdi>}
              </div>
              {reviewed?.expected === match.expectedCbm && reviewed.received === match.receivedCbm
                ? <p className="text-sm text-body">{match.expectedCbm === match.receivedCbm ? t.check.volumeChecked : t.check.volumeSent}</p>
                : write && <VolumeForm key={`${match.orderId}:${match.expectedCbm}:${match.receivedCbm}`} locale={locale}
                    orderId={match.orderId} receiptId={r.id} expected={match.expectedCbm} received={match.receivedCbm} />}
            </div>
          ) : <p className="text-sm text-muted">{t.check.volumeMissing}</p>}
        </Card>

        <Card title={t.check.title}>
          {write ? <CheckForm key={`${r.goodsMatch}:${r.permits}`} locale={locale} receiptId={r.id} match={r.goodsMatch} note={r.matchNote} permits={r.permits} /> : (
            <div className="flex flex-col gap-2">
              <InfoGrid cols={2} items={[
                { label: t.check.matchLabel, value: t.check.match[r.goodsMatch ?? ''] ?? t.check.unset },
                { label: t.check.permitsLabel, value: t.check.permits[r.permits ?? ''] ?? t.check.unset },
              ]} />
              {r.matchNote && <p className="text-sm leading-relaxed text-body">{r.matchNote}</p>}
            </div>
          )}
        </Card>

        <Card title={d.condition}>
          {write ? <ConditionForm locale={locale} receiptId={r.id} condition={r.condition} note={r.conditionNote} /> : (
            <div className="flex flex-col gap-2">
              <div><Badge tone={r.condition === 'ok' ? 'primary' : 'accent'}>{t.condition[r.condition] ?? r.condition}</Badge></div>
              {r.conditionNote && <p className="text-sm leading-relaxed text-body">{r.conditionNote}</p>}
            </div>
          )}
        </Card>

        <Card title={d.lines} pad={write}>
          {write ? <LinesForm key={`${r.forOrderId ?? 'none'}:${lines.map((l) => l.id).join(',')}`} locale={locale} receiptId={r.id} initial={rows} /> : rows.length ? (
            <>
            <Table head={[d.lineName, d.lineQty, d.condition, d.lineNote]}>
              {shown.rows.map((l, i) => (
                <tr key={i}>
                  <td><bdi>{l.name}</bdi></td>
                  <td className="whitespace-nowrap tabular-nums" dir="ltr">{l.qty || '—'}{l.expected != null && ` / ${l.expected}`}</td>
                  <td className="whitespace-nowrap">{l.condition === 'ok' ? t.condition[l.condition] : <Badge tone="accent">{t.condition[l.condition] ?? l.condition}</Badge>}</td>
                  <td>{l.note || '—'}</td>
                </tr>
              ))}
            </Table>
            <Pager d={staffDict(locale)} page={shown.page} total={shown.total} size={PAGE_SIZE} href={pageHref(`${base}/${r.id}`)} />
            </>
          ) : <p className="px-5 pb-5 text-sm text-muted sm:px-6 sm:pb-6">—</p>}
        </Card>
      </div>
    </div>
  );
}
