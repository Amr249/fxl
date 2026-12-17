import 'server-only';
import { inArray } from 'drizzle-orm';
import type { z } from 'zod';
import { getDb, schema as s } from '@/db';
import { ordersRepo } from '@/modules/orders/repo';
import { customsSchema, purchaseSchema, transportSchema } from '@/modules/orders/schema';
import { createCustomsOrder, createPurchaseOrder, createTransportOrder, type Created, type FileGroup } from '@/modules/orders/service';
import { inspectionSchema } from '@/modules/services/inspection/schema';
import { createInspectionOrder } from '@/modules/services/inspection/service';
import { carSchema, equipmentSchema, sourcingSchema, visitSchema } from '@/modules/services/simple/schema';
import { createSimpleOrder } from '@/modules/services/simple/service';
import { supplierPaymentSchema } from '@/modules/services/supplier-payment/schema';
import { createSupplierPaymentOrder } from '@/modules/services/supplier-payment/service';
import type { Draft, UploadKind } from './draft';

// The requests other than shipping that the agent prepares with the customer. Each is checked by the same schema as its
// portal form and created by the same service, when the customer presses Confirm (app/api/agent/confirm). The answers are
// kept in the chat's draft as `form`, under the request type `service`.

export const AGENT_SERVICES = ['customs', 'purchase', 'transport', 'sourcing', 'inspection', 'supplier_payment', 'visit', 'car', 'equipment'] as const;
export type AgentService = (typeof AGENT_SERVICES)[number];
export const isAgentService = (t: unknown): t is AgentService => (AGENT_SERVICES as readonly string[]).includes(String(t));
type Form = Record<string, unknown>;
type Customer = Parameters<typeof createCustomsOrder>[0];

/** Riyadh / Khartoum day, as the forms use it. */
const today = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
const COUNTRIES = 'SA, SD, AE, QA, KW, OM';

/** What the model reads about each request: the fields, their values, and which are needed. Names are the form's own. */
const GUIDE: Record<AgentService, string> = {
  customs: `Customs clearance (FXL clears in Saudi Arabia and Sudan only). Fields:
- importCountry: SA or SD. exportCountry: CN, AE or OTHER.
- commercialName (importer company name, needed), crNumber (commercial registration, needed; Saudi: 10 digits), taxNumber (VAT; Saudi: 15 digits starting and ending with 3).
- mode: sea, air or land (needed). portId: arrival port or airport (find_place in importCountry; needed for sea or air). blNo: bill of lading / airway bill number.
- arrivalDate (YYYY-MM-DD, needed), goodsDescription (needed), goodsValue (number, needed), currency USD, CNY, SAR or SDG.
- needsDelivery: yes or no (delivery to their address after clearance); addressId from my_addresses when yes.
Documents (the customer attaches them with the clip button): commercial invoice, packing list, certificate of origin, B/L.`,
  purchase: `Buying on behalf (FXL buys the products in China for the customer). Fields:
- items: list of {name, description, productUrl, qty} (never ask for a target price); each item needs a name and a link or a description (at least one item).
- budget (number), currency USD, CNY, SAR or SDG.
- needShipping (true/false): FXL also ships it; then destCountry (${COUNTRIES}) and destCityId (find_place destination_city) are needed.
- inspection (true/false): inspect before shipping.`,
  transport: `Domestic transport inside one country (SA, SD, AE, QA or OM). Fields, all needed unless said:
- country, fromCityId and toCityId (find_place destination_city in that country).
- pickupAddress (text). Drop-off: dropoffText (written address), or dropoffAddressId from my_addresses.
- vehicleType: van, pickup, truck or trailer. cargoDescription. pickupDate (YYYY-MM-DD, not in the past).
- Optional: pieces, weightKg, cbm.`,
  sourcing: `Finding a product and supplier in China. Fields:
- productName, specs (description and specifications), qty, unit (piece, set, carton, kg, ton, meter, sqm, container): needed.
- manufacturing: ready (existing product) or custom (made to order, then customisation is needed). samples: yes or no (needed).
- Optional: targetPrice (number) and currency, certificates, links (up to 5 web links), destCountry (${COUNTRIES}) and destCityId, neededBy (YYYY-MM-DD).
Pictures or spec files: the customer attaches them with the clip button.`,
  inspection: `Quality inspection of goods at the supplier in China. Fields, all needed unless said:
- products (what to inspect), quantity, supplierName, supplierContact (phone or WeChat), supplierCityId (find_place china_city).
- inspectionType: pre_shipment, during_production or loading. checks: list of quantity, appearance, specs, packaging, function (at least one).
- readyDate (YYYY-MM-DD, when the goods are ready). Optional: poRef (order number with the supplier).`,
  supplier_payment: `FXL pays the customer's Chinese supplier for them. Fields:
- beneficiary (who receives), method: bank, alipay or wechat. For bank: bankName, accountNo, swift (needed), bankAddress. For alipay/wechat: walletId, or a QR picture (attached with the clip button).
- amount (number, needed), currency USD, CNY, SAR or SDG. purpose (what the payment is for, needed). Optional: dueDate (YYYY-MM-DD).
- The supplier's invoice must be attached with the clip button.`,
  visit: `A visit to factories or a trade fair in China with FXL's help. Fields, all needed unless said:
- purpose: factories, fair or both. fairName (when a fair). cnCityId (find_place china_city).
- fromDate and toDate (YYYY-MM-DD, under 60 days). travellers (number). interests (what they want to see or buy).
- services: list of translator, hotel, pickup (airport pickup), transport, invitation (invitation letter for the visa).`,
  car: `Importing a car. Fields, all needed unless said:
- condition: new or used. make, model, year, qty. Optional: vin (17 characters).
- purchase: fxl (FXL buys it) or bought (the customer already bought it; then sellerName and sellerContact).
- shipMethod: container or roro. destCountry (${COUNTRIES}) and portId (find_place port).
- customs: yes or no (needed for SA and SD: FXL clears it). Optional: budget and currency.`,
  equipment: `Heavy equipment or a production line. Fields, all needed unless said:
- description, kind (machine, line, crane, other), qty. Size of the largest piece: lengthM, widthM, heightM (metres), weightT (tonnes).
- purchased: yes or no (yes: supplierName). inspection: yes or no. Optional: readyDate (YYYY-MM-DD).
- destCountry (${COUNTRIES}), deliverTo: city (destCityId, find_place destination_city) or port (portId, find_place port).
- customs: yes or no (needed for SA and SD).`,
};
export const serviceGuide = (t: AgentService) => GUIDE[t];

/** Flags of the forms are checkboxes ("on"); the model sends true/false. */
const FLAGS = new Set(['needShipping', 'inspection']);
const flagsOf = (t: AgentService, f: Form) =>
  t === 'purchase' ? Object.fromEntries(Object.entries(f).map(([k, v]) => [k, FLAGS.has(k) ? (v === true || v === 'yes' ? 'on' : undefined) : v])) : f;

const ids = (d: Draft, kinds?: UploadKind[]) =>
  Object.entries(d.files ?? {}).filter(([k]) => !kinds || kinds.includes(k as UploadKind)).flatMap(([, v]) => (v ?? []).map((f) => f.id));

/** The draft as the portal form would send it, checked by the form's schema. */
function parse(t: AgentService, d: Draft, intent: 'draft' | 'submit', ack: boolean): z.ZodSafeParseResult<Record<string, unknown>> {
  const form = flagsOf(t, d.form ?? {});
  const raw = { ...form, intent, idempotencyKey: d.key ?? '00000000-0000-4000-8000-000000000000', prohibitedAck: ack ? 'on' : undefined, notes: form.notes };
  const day = today();
  const r: z.ZodSafeParseResult<unknown> =
    t === 'customs' ? customsSchema.safeParse(raw)
    : t === 'purchase' ? purchaseSchema.safeParse(raw)
    : t === 'transport' ? transportSchema(day).safeParse(raw)
    : t === 'sourcing' ? sourcingSchema(day).safeParse(raw)
    : t === 'inspection' ? inspectionSchema(day).safeParse(raw)
    : t === 'visit' ? visitSchema(day).safeParse(raw)
    : t === 'car' ? carSchema(new Date().getUTCFullYear()).safeParse(raw)
    : t === 'equipment' ? equipmentSchema(day).safeParse(raw)
    : supplierPaymentSchema(day).safeParse({ ...raw, qr: d.files?.supplier_qr?.at(-1)?.id, hasInvoice: ids(d, ['supplier_invoice']).length > 0 });
  return r as z.ZodSafeParseResult<Record<string, unknown>>;
}

const issues = (r: z.ZodSafeParseResult<unknown>) =>
  r.success ? [] : [...new Set(r.error.issues.filter((i) => i.message !== 'prohibited').map((i) => `${i.path.join('.') || 'form'}: ${i.message}`))];

/** Wrong values (a past date, a bad link or number): what the form would refuse even in a draft. */
export const formatProblems = (t: AgentService, d: Draft) => issues(parse(t, d, 'draft', false));
/** What is still missing before the customer can send it. Empty = complete. */
export const serviceMissing = (t: AgentService, d: Draft) => issues(parse(t, d, 'submit', true));

/** Cities and ports must exist and be in the right country (the services check again on send). */
export async function checkServicePlaces(f: Form): Promise<string | null> {
  const num = (v: unknown) => (typeof v === 'number' ? v : null);
  const country = String(f.importCountry ?? f.destCountry ?? f.country ?? 'SA');
  const cityKeys = Object.keys(f).filter((k) => k.endsWith('CityId') && num(f[k]));
  const port = num(f.portId);
  if (!cityKeys.length && !port) return null;
  const { cities, ports } = await ordersRepo.places(cityKeys.map((k) => f[k] as number), port ? [port] : []);
  for (const k of cityKeys) {
    const want = k === 'cnCityId' || k === 'supplierCityId' ? 'CN' : country;
    if (cities.get(f[k] as number) !== want) return `${k} is not a city in ${want}: look it up with find_place`;
  }
  if (port && ports.get(port)?.country !== country) return `portId is not a port in ${country}: look it up with find_place`;
  return null;
}

/** Creates the request through the form's own service. Only the customer's own, still unlinked files are attached. */
export async function createServiceRequest(customer: Customer, t: AgentService, d: Draft): Promise<Created | { ok: false; code: string; field?: string }> {
  const p = parse(t, d, 'submit', true);
  if (!p.success) return { ok: false, code: p.error.issues[0]?.message ?? 'invalid' };
  const v = p.data as never;
  const f = d.files ?? {};
  const group = (kind: UploadKind): FileGroup => ({ ids: (f[kind] ?? []).map((x) => x.id), kind });
  switch (t) {
    case 'customs': return createCustomsOrder(customer, v, (['supplier_invoice', 'packing', 'origin', 'purchase_invoice', 'bl'] as UploadKind[]).map(group).filter((g) => g.ids.length));
    case 'purchase': return createPurchaseOrder(customer, v);
    case 'transport': return createTransportOrder(customer, v);
    case 'inspection': return createInspectionOrder(customer, v, ids(d));
    case 'supplier_payment': return createSupplierPaymentOrder(customer, v, ids(d, ['supplier_invoice']), ids(d).filter((x) => !ids(d, ['supplier_invoice', 'supplier_qr']).includes(x)));
    default: return createSimpleOrder(customer, t, v, ids(d));
  }
}

// ---- the confirm card

const NAMES: Record<AgentService, [string, string]> = {
  customs: ['التخليص الجمركي', 'Customs clearance'], purchase: ['الشراء نيابة عنك', 'Buying on behalf'], transport: ['النقل الداخلي', 'Domestic transport'],
  sourcing: ['البحث عن منتج ومورد', 'Product sourcing'], inspection: ['فحص البضاعة', 'Inspection'], supplier_payment: ['الدفع للمورد', 'Supplier payment'],
  visit: ['زيارة المصانع والمعارض', 'Factory / fair visit'], car: ['استيراد سيارة', 'Car import'], equipment: ['معدات ثقيلة وخطوط إنتاج', 'Heavy equipment'],
};
export const serviceName = (t: AgentService, locale: string) => NAMES[t][locale === 'ar' ? 0 : 1];

const LABELS: Record<string, [string, string]> = {
  importCountry: ['دولة الاستيراد', 'Import country'], exportCountry: ['دولة التصدير', 'Export country'], commercialName: ['اسم المنشأة', 'Company name'],
  crNumber: ['السجل التجاري', 'CR number'], taxNumber: ['الرقم الضريبي', 'VAT number'], mode: ['طريقة الشحن', 'Mode'], portId: ['الميناء', 'Port'],
  blNo: ['رقم البوليصة', 'B/L number'], arrivalDate: ['تاريخ الوصول', 'Arrival date'], goodsDescription: ['البضاعة', 'Goods'], goodsValue: ['قيمة البضاعة', 'Goods value'],
  currency: ['العملة', 'Currency'], needsDelivery: ['التوصيل بعد التخليص', 'Delivery after clearance'], addressId: ['العنوان', 'Address'],
  items: ['المنتجات', 'Products'], budget: ['الميزانية', 'Budget'], needShipping: ['الشحن من فليكس', 'Shipping by FXL'], inspection: ['الفحص', 'Inspection'],
  destCountry: ['دولة الوصول', 'Destination country'], destCityId: ['مدينة الوصول', 'Destination city'], country: ['الدولة', 'Country'],
  fromCityId: ['من مدينة', 'From'], toCityId: ['إلى مدينة', 'To'], pickupAddress: ['عنوان الاستلام', 'Pickup address'], dropoffAddressId: ['عنوان التسليم', 'Drop-off'],
  dropoffText: ['عنوان التسليم', 'Drop-off'], vehicleType: ['المركبة', 'Vehicle'], cargoDescription: ['الحمولة', 'Cargo'], pieces: ['عدد القطع', 'Pieces'],
  weightKg: ['الوزن (كجم)', 'Weight (kg)'], cbm: ['الحجم (م³)', 'Volume (m³)'], pickupDate: ['تاريخ الاستلام', 'Pickup date'],
  productName: ['المنتج', 'Product'], specs: ['المواصفات', 'Specifications'], qty: ['الكمية', 'Quantity'], unit: ['الوحدة', 'Unit'], targetPrice: ['السعر المستهدف', 'Target price'],
  manufacturing: ['التصنيع', 'Manufacturing'], customisation: ['التخصيص', 'Customisation'], certificates: ['الشهادات', 'Certificates'], links: ['الروابط', 'Links'],
  samples: ['العينات', 'Samples'], neededBy: ['مطلوب قبل', 'Needed by'], products: ['المنتجات', 'Products'], quantity: ['الكمية', 'Quantity'],
  supplierName: ['المورد', 'Supplier'], supplierContact: ['تواصل المورد', 'Supplier contact'], supplierCityId: ['مدينة المورد', 'Supplier city'], poRef: ['رقم الطلب لدى المورد', 'PO ref'],
  inspectionType: ['نوع الفحص', 'Inspection type'], checks: ['ما يُفحص', 'Checks'], readyDate: ['تاريخ الجاهزية', 'Ready date'],
  beneficiary: ['المستفيد', 'Beneficiary'], method: ['طريقة الدفع', 'Method'], bankName: ['البنك', 'Bank'], accountNo: ['رقم الحساب', 'Account no.'], swift: ['SWIFT', 'SWIFT'],
  bankAddress: ['عنوان البنك', 'Bank address'], walletId: ['حساب المحفظة', 'Wallet ID'], amount: ['المبلغ', 'Amount'], purpose: ['الغرض', 'Purpose'], dueDate: ['تاريخ الاستحقاق', 'Due date'],
  purpose_visit: ['الغرض', 'Purpose'], cnCityId: ['المدينة في الصين', 'City in China'], fairName: ['المعرض', 'Fair'], fromDate: ['من', 'From'], toDate: ['إلى', 'To'],
  travellers: ['عدد المسافرين', 'Travellers'], services: ['الخدمات', 'Services'], interests: ['الاهتمامات', 'Interests'],
  condition: ['الحالة', 'Condition'], make: ['الشركة المصنعة', 'Make'], model: ['الطراز', 'Model'], year: ['سنة الصنع', 'Year'], vin: ['رقم الهيكل', 'VIN'],
  purchase: ['الشراء', 'Purchase'], sellerName: ['البائع', 'Seller'], sellerContact: ['تواصل البائع', 'Seller contact'], shipMethod: ['طريقة الشحن', 'Shipping'],
  customs: ['التخليص الجمركي', 'Customs'], description: ['الوصف', 'Description'], kind: ['النوع', 'Kind'], lengthM: ['الطول (م)', 'Length (m)'], widthM: ['العرض (م)', 'Width (m)'],
  heightM: ['الارتفاع (م)', 'Height (m)'], weightT: ['الوزن (طن)', 'Weight (t)'], purchased: ['تم الشراء', 'Purchased'], deliverTo: ['التسليم إلى', 'Deliver to'], notes: ['ملاحظات', 'Notes'],
};
const OPTIONS: Record<string, [string, string]> = {
  yes: ['نعم', 'Yes'], no: ['لا', 'No'], true: ['نعم', 'Yes'], false: ['لا', 'No'], sea: ['بحري', 'Sea'], air: ['جوي', 'Air'], land: ['بري', 'Land'],
  SA: ['السعودية', 'Saudi Arabia'], SD: ['السودان', 'Sudan'], AE: ['الإمارات', 'UAE'], QA: ['قطر', 'Qatar'], KW: ['الكويت', 'Kuwait'], OM: ['عُمان', 'Oman'], CN: ['الصين', 'China'], OTHER: ['أخرى', 'Other'],
  van: ['فان', 'Van'], truck: ['شاحنة', 'Truck'], trailer: ['تريلا', 'Trailer'], ready: ['منتج جاهز', 'Ready product'], custom: ['تصنيع حسب الطلب', 'Made to order'],
  piece: ['قطعة', 'Piece'], set: ['طقم', 'Set'], carton: ['كرتون', 'Carton'], kg: ['كجم', 'kg'], ton: ['طن', 'Ton'], meter: ['متر', 'Metre'], sqm: ['م²', 'm²'],
  pre_shipment: ['قبل الشحن', 'Pre-shipment'], during_production: ['أثناء الإنتاج', 'During production'], loading: ['أثناء التحميل', 'Loading'],
  appearance: ['المظهر', 'Appearance'], specs: ['المواصفات', 'Specifications'], packaging: ['التغليف', 'Packaging'], function: ['التشغيل', 'Function'],
  bank: ['تحويل بنكي', 'Bank transfer'], alipay: ['Alipay', 'Alipay'], wechat: ['WeChat Pay', 'WeChat Pay'], factories: ['زيارة مصانع', 'Factories'], fair: ['معرض', 'Trade fair'],
  both: ['مصانع ومعرض', 'Factories and fair'], translator: ['مترجم', 'Translator'], hotel: ['فندق', 'Hotel'], transport: ['تنقلات', 'Transport'], invitation: ['خطاب دعوة', 'Invitation letter'],
  new: ['جديدة', 'New'], used: ['مستعملة', 'Used'], fxl: ['تشتريها فليكس', 'FXL buys it'], bought: ['مشتراة', 'Already bought'], container: ['حاوية', 'Container'], roro: ['رورو', 'RoRo'],
  machine: ['آلة', 'Machine'], line: ['خط إنتاج', 'Production line'], crane: ['رافعة', 'Crane'], other: ['أخرى', 'Other'], city: ['مدينة', 'City'], port: ['ميناء', 'Port'],
};
const PICKUP: Record<string, [string, string]> = { vehicleType: ['بيك أب', 'Pickup'], services: ['استقبال من المطار', 'Airport pickup'] };

/** The request in the customer's words, for the confirm card. */
export async function serviceSummary(t: AgentService, d: Draft, locale: string): Promise<{ label: string; value: string }[]> {
  const i = locale === 'ar' ? 0 : 1;
  const f = d.form ?? {};
  const cityIds = Object.keys(f).filter((k) => k.endsWith('CityId') && typeof f[k] === 'number').map((k) => f[k] as number);
  const portId = typeof f.portId === 'number' ? f.portId : null;
  const addr = [f.addressId, f.dropoffAddressId].filter((x): x is string => typeof x === 'string');
  const db = await getDb();
  const [cs, ps, as] = await Promise.all([
    cityIds.length ? db.select({ id: s.cities.id, ar: s.cities.nameAr, en: s.cities.nameEn }).from(s.cities).where(inArray(s.cities.id, cityIds)) : [],
    portId ? db.select({ id: s.ports.id, ar: s.ports.nameAr, en: s.ports.nameEn }).from(s.ports).where(inArray(s.ports.id, [portId])) : [],
    addr.length ? db.select({ id: s.addresses.id, label: s.addresses.label, name: s.addresses.recipientName, district: s.addresses.district, street: s.addresses.street }).from(s.addresses).where(inArray(s.addresses.id, addr)) : [],
  ]);
  const opt = (k: string, v: unknown) => (v === 'pickup' && PICKUP[k] ? PICKUP[k][i] : OPTIONS[String(v)]?.[i] ?? String(v));
  const show = (k: string, v: unknown): string => {
    if (v === null || v === undefined || v === '') return '';
    if (k.endsWith('CityId')) { const c = cs.find((x) => x.id === v); return c ? (i ? c.en : c.ar) : ''; }
    if (k === 'portId') { const p = ps.find((x) => x.id === v); return p ? (i ? p.en : p.ar) : ''; }
    if (k === 'addressId' || k === 'dropoffAddressId') { const a = as.find((x) => x.id === v); return a ? [a.label, a.name, a.district, a.street].filter(Boolean).join('، ') : ''; }
    if (k === 'items' && Array.isArray(v)) return v.map((it: { name?: string; qty?: number }) => `${it.name ?? '—'}${it.qty ? ` × ${it.qty}` : ''}`).join('، ');
    if (Array.isArray(v)) return v.map((x) => opt(k, x)).join('، ');
    if (typeof v === 'object') return '';
    return opt(k, v);
  };
  const rows = [{ label: i ? 'Service' : 'الخدمة', value: NAMES[t][i] }];
  for (const [k, v] of Object.entries(f)) {
    const value = show(k, v);
    if (value) rows.push({ label: (k === 'purpose' && t === 'visit' ? LABELS.purpose_visit : LABELS[k])?.[i] ?? k, value });
  }
  const files = Object.values(d.files ?? {}).flat().map((x) => x.name);
  if (files.length) rows.push({ label: i ? 'Files' : 'الملفات', value: files.join('، ') });
  return rows;
}
