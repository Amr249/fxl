import 'server-only';
import type { ReactNode } from 'react';
import { fill, getDict } from '@/lib/i18n';
import { fmtDate } from '@/lib/format';
import { MONEY_FILE_KINDS, seesMoney, staffVisibleFiles } from '@/modules/files/access';
import { filesForOrder } from '@/modules/files/service';
import { STAFF_DOC_KINDS } from '@/modules/documents/repo';
import { StaffDocumentForm } from '@/modules/documents/staff-form';
import { ButtonA, ButtonLink, Card, Frame, InfoGrid, Money, Stat, Table } from '@/ui';
import { FileList } from '@/ui/upload';
import { dict as payDict } from '@/modules/services/supplier-payment/i18n';
import { supplierPayOf } from '@/modules/services/supplier-payment/payee';
import { PayeeView } from '@/modules/services/supplier-payment/payee-view';
import { dict as warehouseDict } from '@/modules/warehouse/i18n';
import { OrderGoodsMatch } from '@/modules/warehouse/ops-views';
import { warehouseRepo } from '@/modules/warehouse/repo';
import { ReceiptCard, receiptsSummary } from '@/modules/warehouse/views';
import { dict } from './i18n';
import { ordersRepo } from './repo';
import { CONTAINER_INFO, PACKING_EDITABLE } from './schema';

type Item = { label: string; value: ReactNode };
const Ltr = ({ children }: { children: ReactNode }) => <bdi dir="ltr">{children}</bdi>;
const n3 = (v: string | number) => Number(v).toLocaleString('en-US', { maximumFractionDigits: 3 });
/** Paid add-ons ticked on the shipping form (orders.details.addons). */
const addonsOf = (details: unknown): ('madeInChinaLabel' | 'reinforcedPacking')[] => {
  const a = (details && typeof details === 'object' ? (details as { addons?: Record<string, unknown> }).addons : undefined) ?? {};
  return (['madeInChinaLabel', 'reinforcedPacking'] as const).filter((k) => a[k] === true);
};

/**
 * Type-specific details of an order (shipping / customs / purchase / transport), the packing list summary
 * and the attached files. Rendered by the customer order page (staff = false) and the staff order page (staff = true,
 * viewer = the employee). Operations see no prices, budgets or goods values, and no money or ACD files they do not handle
 * (modules/files/access.ts); without a viewer the staff view hides them too. The caller must have checked access to the order.
 */
export async function OrderTypeDetails({ orderId, type, locale, staff = false, viewer }: { orderId: string; type: string; locale: string; staff?: boolean; viewer?: { id: string; role: string } }) {
  const me = viewer ?? { id: '', role: 'ops' };
  const money = !staff || seesMoney(me.role);
  const [d, packing, allFiles, receipts] = await Promise.all([
    ordersRepo.typeDetails(orderId), ordersRepo.packing(orderId), filesForOrder(orderId, { customerView: !staff }),
    type === 'shipping' ? warehouseRepo.forOrder(orderId) : Promise.resolve([]),
  ]);
  const files = staff ? await staffVisibleFiles(me, allFiles) : allFiles;
  const receiptPhotos = await warehouseRepo.photos(receipts.map((r) => r.id), { customerView: !staff });
  if (!d) return null;
  const t = getDict(locale);
  const m = dict(locale);
  const x = m.details;
  const L = (ar?: string | null, en?: string | null) => (locale === 'ar' ? ar : en) || '—';
  const country = (c?: string | null) => (c ? (t.countries as Record<string, string>)[c] ?? c : '—');
  const modeLabel = (v?: string | null) => (v ? (m.common as Record<string, string>)[v] ?? v : '—');
  const yesNo = (b: boolean) => (b ? x.yes : x.no);
  const arrow = locale !== 'ar' ? '→' : '←';
  const o = d.order;
  const addr = d.address ? <>{d.address.label || d.address.recipientName} · {L(d.address.cityAr, d.address.cityEn)}{d.address.street ? ` · ${d.address.street}` : d.address.addressText ? ` · ${d.address.addressText}` : ''}</> : null;
  const supplierPay = d.kind === 'shipping' ? supplierPayOf(o.details) : null;
  let items: Item[] = [];
  let extra: ReactNode = null;

  if (d.kind === 'shipping' && d.shipping) {
    const s = d.shipping.d;
    const sh = t.shipping;
    items = [
      { label: x.cnCity, value: L(d.shipping.originAr, d.shipping.originEn) },
      { label: x.dest, value: `${L(d.shipping.destAr, d.shipping.destEn)} · ${country(s.destCountry)}` },
      { label: x.mode, value: s.mode ? `${modeLabel(s.mode)}${s.seaMethod ? ' · ' + (s.seaMethod === 'fcl' ? 'FCL' : 'LCL') : ''}` : '—' },
      ...(d.containers.length ? [{ label: x.containers, value: d.containers.map((k) => `${k.qty} × ${CONTAINER_INFO[k.type as keyof typeof CONTAINER_INFO]?.[locale !== 'ar' ? 'en' : 'ar'] ?? k.type}`).join('، ') }] : []),
      { label: x.delivery, value: s.delivery ? ({ door: x.door, port: x.portToPort, airport: x.airport } as Record<string, string>)[s.delivery] : '—' },
      ...(s.portId ? [{ label: x.port, value: L(d.shipping.portAr, d.shipping.portEn) }] : []),
      ...(addr ? [{ label: sh.address, value: addr }] : []),
      { label: x.consolidation, value: s.isConsolidation ? fill(x.multi, { n: s.supplierCount }) : x.single },
      { label: x.packing, value: s.packingMethod ? ({ manual: x.pmManual, files: x.pmFiles, template: x.pmTemplate, contact: x.pmContact } as Record<string, string>)[s.packingMethod] : '—' },
      ...(d.suppliers[0] ? [{ label: x.supplier, value: <><bdi>{d.suppliers[0].name}</bdi>{d.suppliers[0].phoneWechat && <> · <Ltr>{d.suppliers[0].phoneWechat}</Ltr></>}</> }] : []),
      { label: x.cargo, value: s.cargoDescription },
      { label: x.addons, value: addonsOf(o.details).map((k) => (k === 'madeInChinaLabel' ? x.addonLabel : x.addonReinforced)).join('، ') || x.none },
    ];
  } else if (d.kind === 'customs' && d.customs) {
    const c = d.customs.d;
    const cu = m.customs;
    items = [
      { label: cu.commercialName, value: c.commercialName && <bdi>{c.commercialName}</bdi> },
      { label: cu.crNumber, value: c.crNumber && <Ltr>{c.crNumber}</Ltr> },
      { label: cu.taxNumber, value: c.taxNumber && <Ltr>{c.taxNumber}</Ltr> },
      { label: x.route, value: `${country(c.exportCountry)} ${arrow} ${country(c.importCountry)}` },
      { label: cu.mode, value: modeLabel(c.mode) },
      { label: cu.port, value: L(d.customs.portAr, d.customs.portEn) },
      { label: cu.blNo, value: c.blNo && <Ltr>{c.blNo}</Ltr> },
      { label: cu.arrivalDate, value: fmtDate(c.arrivalDate, locale) },
      ...(money ? [{ label: cu.goodsValue, value: c.goodsValue ? <Money amount={c.goodsValue} currency={c.currency} /> : null }] : []),
      { label: cu.needsDelivery, value: c.needsDelivery ? (addr ?? x.yes) : x.no },
      { label: cu.goodsDescription, value: c.goodsDescription },
    ];
  } else if (d.kind === 'purchase' && d.purchase) {
    const p = d.purchase.d;
    const pu = m.purchase;
    items = [
      { label: pu.destCity, value: `${L(d.purchase.destAr, d.purchase.destEn)} · ${country(p.destCountry)}` },
      ...(money ? [{ label: pu.budgetLabel, value: p.budget ? <Money amount={p.budget} currency={p.currency} /> : null }] : []),
      { label: pu.needShipping, value: yesNo(p.needShipping) },
      { label: pu.inspection, value: yesNo(p.inspection) },
    ];
    if (d.items.length) {
      extra = (
        <div className="mt-6 flex flex-col gap-3">
          <p className="text-sm text-ink">{x.items}</p>
          <Table head={[pu.name, x.qty, ...(money ? [x.price] : []), x.link]}>
            {d.items.map((it) => (
              <tr key={it.id}>
                <td className="min-w-48">
                  <div className="flex items-center gap-3">
                    {it.imageFileId && (
                      // eslint-disable-next-line @next/next/no-img-element -- private file behind the session-checked files route
                      <img src={`/api/files/${it.imageFileId}`} alt="" className="size-12 shrink-0 rounded-xs bg-bg object-cover" />
                    )}
                    <div className="flex flex-col gap-0.5">
                      <span className="text-ink"><bdi>{it.name}</bdi></span>
                      {it.description && <span className="text-xs leading-relaxed text-muted">{it.description}</span>}
                    </div>
                  </div>
                </td>
                <td className="tabular-nums" dir="ltr">{it.qty.toLocaleString('en-US')}</td>
                {money && <td>{it.targetPrice ? <Money amount={it.targetPrice} currency={p.currency} /> : '—'}</td>}
                <td>{it.productUrl ? <a href={it.productUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline hover:text-accent-text">{x.openLink}</a> : '—'}</td>
              </tr>
            ))}
          </Table>
        </div>
      );
    }
  } else if (d.kind === 'transport' && d.transport) {
    const r = d.transport.d;
    const tr = m.transport;
    const drop = d.transport.drop;
    items = [
      { label: tr.country, value: country(r.country) },
      { label: x.route, value: `${L(d.transport.fromAr, d.transport.fromEn)} ${arrow} ${L(d.transport.toAr, d.transport.toEn)}` },
      { label: tr.vehicle, value: r.vehicleType ? (tr as Record<string, string>)[r.vehicleType] : null },
      { label: tr.pickupDate, value: fmtDate(r.pickupDate, locale) },
      { label: tr.pickupAddress, value: r.pickupAddress },
      { label: tr.dropoff, value: drop ? <>{drop.label || drop.recipientName} · {L(d.transport.dropCityAr, d.transport.dropCityEn)}{drop.street ? ` · ${drop.street}` : drop.addressText ? ` · ${drop.addressText}` : ''}</> : r.dropoffText },
      { label: tr.pieces, value: r.pieces != null ? <Ltr>{r.pieces.toLocaleString('en-US')}</Ltr> : null },
      { label: tr.weight, value: r.weightKg ? <Ltr>{Number(r.weightKg).toLocaleString('en-US')} kg</Ltr> : null },
      { label: tr.cbm, value: r.cbm ? <Ltr>{n3(r.cbm)} m³</Ltr> : null },
      { label: tr.cargoDescription, value: r.cargoDescription },
    ];
  }
  if (o.notes) items.push({ label: x.notes, value: o.notes });

  const method = d.kind === 'shipping' ? d.shipping?.d.packingMethod : null;
  const showPacking = !!packing || method === 'manual' || method === 'template' || (d.kind === 'shipping' && PACKING_EDITABLE.includes(o.status));
  const editable = PACKING_EDITABLE.includes(o.status);
  const packingHref = `/${locale}/orders/${orderId}/packing`;

  return (
    <div className="flex flex-col gap-5">
      <Card label={(t.orders.tabs as Record<string, string>)[type] ?? type} title={x.title}>
        {items.length ? <InfoGrid items={items} cols={3} /> : <p className="text-sm text-muted">—</p>}
        {extra}
      </Card>

      {receipts.length > 0 && (
        <Card label={warehouseDict(locale).label} title={warehouseDict(locale).details.title} action={<span className="text-sm text-muted">{receiptsSummary(locale, receipts)}</span>}>
          <ul className="flex flex-col gap-3">
            {receipts.map((r) => (
              <li key={r.id} className="rounded-xs bg-bg p-4"><ReceiptCard r={r} photos={receiptPhotos.filter((p) => p.refId === r.id)} locale={locale} /></li>
            ))}
          </ul>
        </Card>
      )}

      {supplierPay && (
        <Card title={payDict(locale).requestTitle}><PayeeView d={supplierPay} locale={locale} money={money} /></Card>
      )}

      {staff && <OrderGoodsMatch orderId={orderId} locale={locale} />}

      {showPacking && (
        <Card label={m.packing.title} title={m.packing.summary}
          action={!staff ? <ButtonLink href={packingHref} variant={editable ? 'primary' : 'outline'} size="sm" icon={editable ? 'document' : 'eye'}>{editable ? m.packing.edit : m.packing.open}</ButtonLink>
            : packing ? <ButtonA href={`/api/orders/${orderId}/packing-xlsx`} download variant="outline" size="sm" icon="download">{m.packing.downloadXlsx}</ButtonA> : null}>
          {packing ? (
            <div className="flex flex-col gap-5">
              <Frame cols={3}>
                <Stat value={<span dir="ltr">{packing.totalCartons.toLocaleString('en-US')}</span>} label={m.packing.totalCartons} icon="package" tone="primary" />
                <Stat value={<span dir="ltr">{n3(packing.totalCbm)}</span>} label={m.packing.totalCbm} icon="container" />
                <Stat value={<span dir="ltr">{Number(packing.totalKg).toLocaleString('en-US')}</span>} label={m.packing.totalKg} icon="weight" />
              </Frame>
              {(packing.invoiceNo || packing.shipper || packing.consignee) && (
                <InfoGrid cols={4} items={[
                  { label: m.packing.invoiceNo, value: packing.invoiceNo && <Ltr>{packing.invoiceNo}</Ltr> },
                  { label: m.packing.invoiceDate, value: fmtDate(packing.invoiceDate, locale) },
                  { label: m.packing.shipper, value: packing.shipper && <bdi>{packing.shipper}</bdi> },
                  { label: m.packing.consignee, value: packing.consignee && <bdi>{packing.consignee}</bdi> },
                ]} />
              )}
              {staff && packing.cartons.length > 0 && (
                <Table head={['#', m.packing.count, m.packing.grossKg, m.packing.dims, m.packing.rowCbm, m.packing.items]}>
                  {packing.cartons.map((c, i) => (
                    <tr key={c.id}>
                      <td className="tabular-nums">{i + 1}</td>
                      <td className="tabular-nums" dir="ltr">{c.cartons}</td>
                      <td className="tabular-nums" dir="ltr">{c.grossKg ? Number(c.grossKg) : '—'}</td>
                      <td className="whitespace-nowrap tabular-nums" dir="ltr">{[c.lCm, c.wCm, c.hCm].map((v) => (v ? Number(v) : '—')).join(' × ')}</td>
                      <td className="tabular-nums" dir="ltr">{n3((c.cartons * Number(c.lCm ?? 0) * Number(c.wCm ?? 0) * Number(c.hCm ?? 0)) / 1_000_000)}</td>
                      <td className="text-body">{c.items.map((it) => `${it.name} × ${it.qty}${it.hsCode ? ` (HS ${it.hsCode})` : ''}`).join('، ') || '—'}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </div>
          ) : <p className="text-sm text-muted">{m.packing.empty}</p>}
        </Card>
      )}

      <Card title={x.files}>
        <FileList locale={locale} empty={x.noFiles}
          files={files.map((f) => ({ id: f.id, name: f.name, size: f.size, mime: f.mime, createdAt: f.createdAt, kindLabel: m.kinds[f.kind] ?? f.kind }))} />
        {staff && viewer && (
          <StaffDocumentForm locale={locale} orderId={orderId}
            kinds={STAFF_DOC_KINDS.filter((k) => money || !MONEY_FILE_KINDS.includes(k)).map((k) => [k, m.kinds[k] ?? k])} />
        )}
      </Card>
    </div>
  );
}
