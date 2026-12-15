import 'server-only';
import type { ReactNode } from 'react';
import { fill, getDict } from '@/lib/i18n';
import { fmtDate } from '@/lib/format';
import { seesMoney, staffVisibleFiles } from '@/modules/files/access';
import { filesForOrder } from '@/modules/files/service';
import { dict as ordersDict } from '@/modules/orders/i18n';
import { Alert, Card, InfoGrid, Money } from '@/ui';
import { FileList } from '@/ui/upload';
import { dict } from './i18n';
import { simpleRepo } from './repo';
import { isOversize, isSimpleType, type CarDetails, type EquipmentDetails, type SourcingDetails, type VisitDetails } from './schema';

type Item = { label: string; value: ReactNode };
const Ltr = ({ children }: { children: ReactNode }) => <bdi dir="ltr">{children}</bdi>;
const n = (v?: number | null, digits = 3) => (v == null ? null : <Ltr>{v.toLocaleString('en-US', { maximumFractionDigits: digits })}</Ltr>);
const days = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000) + 1;

/** Answers of a sourcing / visit / car / equipment request, plus its files. The caller has checked access. */
export async function SimpleDetails({ orderId, type, locale, staff, viewer }: { orderId: string; type: string; locale: string; staff: boolean; viewer?: { id: string; role: string } }) {
  if (!isSimpleType(type)) return null;
  // staff view: operations see no target price or budget and no money files; without a viewer they are hidden too
  const me = viewer ?? { id: '', role: 'ops' };
  const money = !staff || seesMoney(me.role);
  const [o, allFiles] = await Promise.all([simpleRepo.order(orderId), filesForOrder(orderId, { customerView: !staff })]);
  if (!o) return null;
  const files = staff ? await staffVisibleFiles(me, allFiles) : allFiles;
  const t = getDict(locale);
  const m = ordersDict(locale);
  const s = dict(locale);
  const d = (o.details ?? {}) as Record<string, unknown>;
  const country = (c?: unknown) => (typeof c === 'string' ? (t.countries as Record<string, string>)[c] ?? c : null);
  const yn = (v?: unknown) => (v === 'yes' ? s.common.yes : v === 'no' ? s.common.no : null);
  const num = (k: string) => (typeof d[k] === 'number' ? (d[k] as number) : undefined);
  const names = await simpleRepo.names([num('destCityId'), num('cnCityId')].filter((x): x is number => !!x), [num('portId')].filter((x): x is number => !!x));
  const L = (r?: { nameAr: string; nameEn: string }) => (r ? (locale === 'en' ? r.nameEn : r.nameAr) : null);
  const city = (k: string) => L(names.cities.get(num(k) ?? 0));
  const port = () => { const p = names.ports.get(num('portId') ?? 0); return p ? <>{L(p)}{p.code && <> · <Ltr>{p.code}</Ltr></>}</> : null; };
  const place = (k: string) => [city(k), country(d.destCountry)].filter(Boolean).join(' · ') || null;
  const customs = (c: unknown) => (c === 'yes' ? s.common.customsYes : c === 'no' ? s.common.customsNo : null);
  let items: Item[] = [];
  let note: ReactNode = null;

  if (type === 'sourcing') {
    const v = d as Partial<SourcingDetails>;
    const x = s.sourcing;
    items = [
      { label: x.name, value: v.productName && <bdi>{v.productName}</bdi> },
      { label: x.qty, value: v.qty != null ? <>{n(v.qty)} {x.units[v.unit ?? 'piece']}</> : null },
      ...(money ? [{ label: x.targetPrice, value: v.targetPrice != null ? <Money amount={v.targetPrice} currency={v.currency} /> : null }] : []),
      { label: x.manufacturing, value: v.manufacturing ? (v.manufacturing === 'custom' ? x.custom : x.ready) : null },
      ...(v.manufacturing === 'custom' ? [{ label: x.customisation, value: v.customisation }] : []),
      { label: x.certificates, value: v.certificates && <bdi>{v.certificates}</bdi> },
      { label: x.samples, value: yn(v.samples) },
      { label: s.common.destination, value: place('destCityId') },
      { label: x.neededBy, value: v.neededBy ? fmtDate(v.neededBy, locale) : null },
      { label: x.specs, value: v.specs },
    ];
    if (v.links?.length) {
      items.push({
        label: x.links,
        value: (
          <ul className="flex flex-col gap-1">
            {v.links.map((l, i) => (
              <li key={i} className="truncate"><a href={l} target="_blank" rel="noopener noreferrer nofollow" dir="ltr" className="text-primary underline underline-offset-4 hover:text-accent-text">{l.replace(/^https?:\/\//i, '')}</a></li>
            ))}
          </ul>
        ),
      });
    }
  } else if (type === 'visit') {
    const v = d as Partial<VisitDetails>;
    const x = s.visit;
    items = [
      { label: x.purpose, value: v.purpose ? { factories: x.factories, fair: x.fair, both: x.both }[v.purpose] : null },
      { label: x.city, value: city('cnCityId') },
      ...(v.purpose !== 'factories' ? [{ label: x.fairName, value: v.fairName && <bdi>{v.fairName}</bdi> }] : []),
      { label: x.from, value: v.fromDate ? fmtDate(v.fromDate, locale) : null },
      { label: x.to, value: v.toDate ? <>{fmtDate(v.toDate, locale)}{v.fromDate && <span className="text-muted"> · {fill(x.days, { n: days(v.fromDate, v.toDate) })}</span>}</> : null },
      { label: x.travellers, value: n(v.travellers) },
      { label: x.services, value: v.services?.length ? v.services.map((k) => x.opts[k] ?? k).join('، ') : null },
      { label: x.interests, value: v.interests },
    ];
  } else if (type === 'car') {
    const v = d as Partial<CarDetails>;
    const x = s.car;
    items = [
      { label: x.condition, value: v.condition ? x[v.condition] : null },
      { label: `${x.make} / ${x.model}`, value: v.make || v.model ? <bdi>{[v.make, v.model].filter(Boolean).join(' ')}</bdi> : null },
      { label: x.year, value: v.year != null ? <Ltr>{v.year}</Ltr> : null },
      { label: x.qty, value: n(v.qty) },
      { label: x.vin, value: v.vin && <Ltr>{v.vin}</Ltr> },
      { label: x.purchase, value: v.purchase ? (v.purchase === 'fxl' ? x.fxlBuys : x.bought) : null },
      ...(v.purchase === 'bought' ? [{ label: x.seller, value: v.sellerName || v.sellerContact ? <><bdi>{v.sellerName ?? ''}</bdi>{v.sellerContact && <> · <Ltr>{v.sellerContact}</Ltr></>}</> : null }] : []),
      { label: x.method, value: v.shipMethod ? (v.shipMethod === 'roro' ? x.roro : x.container) : null },
      { label: s.common.destCountry, value: country(v.destCountry) },
      { label: s.common.port, value: port() },
      { label: s.common.customs, value: customs(v.customs) },
      ...(money ? [{ label: s.common.budget, value: v.budget != null ? <Money amount={v.budget} currency={v.currency} /> : null }] : []),
    ];
  } else {
    const v = d as Partial<EquipmentDetails>;
    const x = s.equipment;
    const dims = [v.lengthM, v.widthM, v.heightM];
    items = [
      { label: x.kind, value: v.kind ? x[v.kind] : null },
      { label: x.qty, value: n(v.qty) },
      { label: x.size, value: dims.some((k) => k != null) ? <Ltr>{dims.map((k) => (k == null ? '—' : k.toLocaleString('en-US'))).join(' × ')} m</Ltr> : null },
      { label: x.weight, value: v.weightT != null ? <Ltr>{v.weightT.toLocaleString('en-US')} t</Ltr> : null },
      { label: x.purchased, value: yn(v.purchased) },
      ...(v.purchased === 'yes' ? [{ label: x.supplier, value: v.supplierName && <bdi>{v.supplierName}</bdi> }] : []),
      { label: x.inspection, value: yn(v.inspection) },
      { label: x.readyDate, value: v.readyDate ? fmtDate(v.readyDate, locale) : null },
      { label: x.deliverTo, value: v.deliverTo === 'port' ? <>{port() ?? '—'} · {country(v.destCountry)}</> : v.deliverTo === 'city' ? place('destCityId') : country(v.destCountry) },
      { label: s.common.customs, value: customs(v.customs) },
      { label: x.description, value: v.description },
    ];
    if (isOversize(v)) note = <Alert tone="warning">{x.oversize}</Alert>;
  }
  if (o.notes) items.push({ label: s.common.notes, value: o.notes });

  return (
    <div className="flex flex-col gap-5">
      <Card label={(t.orders.tabs as Record<string, string>)[type] ?? type} title={s.common.title}>
        <div className="flex flex-col gap-5">
          {note}
          <InfoGrid items={items} cols={3} />
        </div>
      </Card>
      <Card title={s.common.files}>
        <FileList locale={locale} empty={s.common.noFiles}
          files={files.map((f) => ({ id: f.id, name: f.name, size: f.size, mime: f.mime, createdAt: f.createdAt, kindLabel: m.kinds[f.kind] ?? f.kind }))} />
      </Card>
    </div>
  );
}
