import 'server-only';
import { asc, eq } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { getDict } from '@/lib/i18n';
import { dict } from './i18n';
import { cleanWaybill, type Waybill } from './waybill-fields';

// Fills the invoice's shipment details from the order (request answers, packing list, shipment, address).
// Staff corrections (invoices.waybill) win over the automatic values. Values are in the page's language.

const num = (v: unknown, digits = 2) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n.toLocaleString('en-US', { maximumFractionDigits: digits }) : '';
};
/** Volumetric weight in kg from CBM: air 1:167, land 1:333, sea 1:1000 (revenue tonne). */
const volKg = (cbm: unknown, mode: string | null | undefined) => {
  const c = Number(cbm);
  if (!Number.isFinite(c) || c <= 0) return '';
  return num(c * (mode === 'air' ? 167 : mode === 'land' ? 333 : 1000), 0);
};

export async function deriveWaybill(orderId: string, locale: string): Promise<Waybill> {
  const db = await getDb();
  const en = locale === 'en';
  const g = getDict(locale);
  const wb = dict(locale).wb;
  const country = (c: string | null | undefined) => (c ? ((g.countries as Record<string, string>)[c] ?? c) : '');
  const cityRow = async (id: number | null | undefined) => (id ? (await db.select().from(s.cities).where(eq(s.cities.id, id)).limit(1))[0] ?? null : null);
  const cityName = (c: { nameAr: string; nameEn: string } | null) => (c ? (en ? c.nameEn : c.nameAr) : '');
  const place = (city: string, code: string | null | undefined) => [city, country(code)].filter(Boolean).join(en ? ', ' : '، ');

  const [o] = await db.select({ order: s.orders, customer: s.customers }).from(s.orders)
    .innerJoin(s.customers, eq(s.customers.id, s.orders.customerId)).where(eq(s.orders.id, orderId)).limit(1);
  if (!o) return {};
  const { order, customer } = o;
  const w: Waybill = {
    registrationName: customer.companyName || customer.fullName,
    recipientName: customer.companyName ? `${customer.fullName} — ${customer.companyName}` : customer.fullName,
    recipientPhone: customer.phone,
    reference: order.orderNo,
    serviceType: ((g.services as Record<string, string[]>)[order.type] ?? [])[0] ?? '',
  };

  // delivery address of the request
  if (order.addressId) {
    const [a] = await db.select().from(s.addresses).where(eq(s.addresses.id, order.addressId)).limit(1);
    if (a) {
      const c = await cityRow(a.cityId);
      w.recipientName = a.recipientName;
      w.recipientPhone = a.phone;
      w.recipientArea = [cityName(c), a.district].filter(Boolean).join(en ? ', ' : '، ') || country(a.country);
      w.recipientAddress = a.addressText || [a.street, a.buildingNo && `${en ? 'Bldg' : 'مبنى'} ${a.buildingNo}`, a.postalCode, a.shortAddress].filter(Boolean).join(en ? ', ' : '، ');
    }
  }

  let mode: string | null = null;
  let cbm: unknown = null;

  if (order.type === 'shipping') {
    const [sd] = await db.select().from(s.shippingDetails).where(eq(s.shippingDetails.orderId, orderId)).limit(1);
    if (sd) {
      mode = sd.mode;
      const [cn, dest] = await Promise.all([cityRow(sd.cnCityId), cityRow(sd.destCityId)]);
      w.origin = place(cityName(cn), 'CN');
      w.dest = place(cityName(dest), sd.destCountry);
      w.senderArea = cityName(cn);
      if (!w.recipientArea) w.recipientArea = cityName(dest);
      const containers = await db.select().from(s.orderContainers).where(eq(s.orderContainers.orderId, orderId));
      w.shipmentType = [wb.modes[sd.mode ?? ''] ?? '', sd.seaMethod ? sd.seaMethod.toUpperCase() : '', containers.map((c) => `${c.qty}×${c.type}`).join(' + ')].filter(Boolean).join(' · ');
      w.serviceType = wb.delivery[sd.delivery ?? ''] ?? w.serviceType;
      w.items = sd.cargoDescription ?? '';
    }
    const [sup] = await db.select().from(s.orderSuppliers).where(eq(s.orderSuppliers.orderId, orderId)).orderBy(asc(s.orderSuppliers.id)).limit(1);
    if (sup) { w.senderName = sup.name; w.senderPhone = sup.phoneWechat ?? ''; }
  } else if (order.type === 'transport') {
    const [td] = await db.select().from(s.transportDetails).where(eq(s.transportDetails.orderId, orderId)).limit(1);
    if (td) {
      mode = 'land';
      const [from, to] = await Promise.all([cityRow(td.fromCityId), cityRow(td.toCityId)]);
      w.origin = place(cityName(from), td.country);
      w.dest = place(cityName(to), td.country);
      w.senderArea = cityName(from);
      w.senderAddress = td.pickupAddress ?? '';
      if (!w.recipientArea) w.recipientArea = cityName(to);
      if (!w.recipientAddress && td.dropoffText) w.recipientAddress = td.dropoffText;
      w.shipmentType = [wb.modes.land, wb.vehicles[td.vehicleType ?? ''] ?? ''].filter(Boolean).join(' · ');
      w.items = td.cargoDescription ?? '';
      w.packages = td.pieces ? String(td.pieces) : '';
      w.weightKg = num(td.weightKg);
      cbm = td.cbm;
    }
  } else if (order.type === 'customs') {
    const [cd] = await db.select().from(s.customsDetails).where(eq(s.customsDetails.orderId, orderId)).limit(1);
    if (cd) {
      mode = cd.mode;
      w.registrationName = cd.commercialName || w.registrationName;
      w.origin = country(cd.exportCountry);
      w.dest = country(cd.importCountry);
      w.shipmentType = wb.modes[cd.mode ?? ''] ?? '';
      w.items = cd.goodsDescription ?? '';
      if (cd.blNo) w.reference = `${order.orderNo} · ${cd.blNo}`;
    }
  } else if (order.type === 'purchase') {
    const [pd] = await db.select().from(s.purchaseDetails).where(eq(s.purchaseDetails.orderId, orderId)).limit(1);
    const items = await db.select({ name: s.purchaseItems.name, qty: s.purchaseItems.qty }).from(s.purchaseItems).where(eq(s.purchaseItems.orderId, orderId));
    w.origin = country('CN');
    if (pd) { const c = await cityRow(pd.destCityId); w.dest = place(cityName(c), pd.destCountry); }
    w.items = items.map((i) => `${i.name} × ${i.qty}`).join(en ? ', ' : '، ');
  } else {
    // FXL service types keep their answers in orders.details
    const d = (order.details ?? {}) as Record<string, unknown>;
    const str = (k: string) => (typeof d[k] === 'string' ? (d[k] as string) : '');
    const destCity = await cityRow(typeof d.destCityId === 'number' ? d.destCityId : null);
    if (str('destCountry')) w.dest = place(cityName(destCity), str('destCountry'));
    w.origin = country('CN');
    w.items = str('productName') || str('products') || str('description') || [str('make'), str('model'), str('year')].filter(Boolean).join(' ');
    if (str('supplierName')) w.senderName = str('supplierName');
    if (str('supplierContact')) w.senderPhone = str('supplierContact');
    if (order.type === 'car') mode = 'sea';
  }

  // packing list: cartons, weight, CBM, supplier invoice, dimensions of a single carton type
  const [pl] = await db.select().from(s.packingLists).where(eq(s.packingLists.orderId, orderId)).limit(1);
  if (pl) {
    if (pl.totalCartons) w.packages = String(pl.totalCartons);
    if (Number(pl.totalKg) > 0) w.weightKg = num(pl.totalKg);
    if (Number(pl.totalCbm) > 0) cbm = pl.totalCbm;
    if (pl.invoiceNo) w.supplierInvoice = pl.invoiceNo;
    if (pl.shipper) w.senderName = pl.shipper;
    const rows = await db.select().from(s.packingCartons).where(eq(s.packingCartons.packingListId, pl.id));
    if (rows.length === 1) { w.lengthCm = num(rows[0].lCm, 1); w.widthCm = num(rows[0].wCm, 1); w.heightCm = num(rows[0].hCm, 1); }
  }

  // shipment record: tracking number, measured weight / CBM
  const [sh] = await db.select().from(s.shipments).where(eq(s.shipments.orderId, orderId)).orderBy(asc(s.shipments.id)).limit(1);
  if (sh) {
    w.reference = `${order.orderNo} · ${sh.trackingNo}`;
    if (!w.weightKg) w.weightKg = num(sh.weightKg);
    if (!cbm) cbm = sh.cbm;
    mode = mode ?? sh.mode;
  }
  w.volWeightKg = volKg(cbm, mode);

  return cleanWaybill(w);
}

/** Automatic values, the staff corrections, and the merged result shown on the invoice. */
export async function waybillFor(inv: { orderId: string; waybill: unknown }, locale: string) {
  const auto = await deriveWaybill(inv.orderId, locale);
  const overrides = cleanWaybill(inv.waybill);
  return { auto, overrides, merged: { ...auto, ...overrides } as Waybill };
}
