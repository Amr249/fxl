import { z } from 'zod';
import { DEST_COUNTRIES, HOME_COUNTRIES, TRANSPORT_COUNTRIES } from '@/lib/countries';
import { checkPayee, shippingPayee, shippingPayeeShape } from '@/modules/services/supplier-payment/payee';
import { DOC_FIELD, docsAtSend, PACKING_METHODS } from './required-docs';

export const ORDER_TYPES = ['shipping', 'customs', 'purchase', 'transport', 'sourcing', 'inspection', 'supplier_payment', 'visit', 'car', 'equipment'] as const;
export type OrderType = (typeof ORDER_TYPES)[number];
/** Order number prefix per request type: SH-2611-0001 … */
export const ORDER_PREFIX: Record<OrderType, string> = {
  shipping: 'SH', customs: 'CU', purchase: 'PU', transport: 'TR',
  sourcing: 'SO', inspection: 'IN', supplier_payment: 'SP', visit: 'VI', car: 'CA', equipment: 'EQ',
};
/** Request types handled by the original forms; the others keep their answers in orders.details (see modules/services). */
export const CORE_TYPES = ['shipping', 'customs', 'purchase', 'transport'] as const;

export const CONTAINER_TYPES = ['20GP', '40GP', '40HC', '45HC'] as const;
export const CONTAINER_INFO: Record<(typeof CONTAINER_TYPES)[number], { ar: string; en: string; maxKg: number }> = {
  '20GP': { ar: '20 قدم — عادي', en: "20' Standard", maxKg: 20000 },
  '40GP': { ar: '40 قدم — عادي', en: "40' Standard", maxKg: 26000 },
  '40HC': { ar: '40 قدم — مكعب عالي', en: "40' High Cube", maxKg: 26000 },
  '45HC': { ar: '45 قدم — مكعب عالي', en: "45' High Cube", maxKg: 27500 },
};

export const VEHICLES = ['van', 'pickup', 'truck', 'trailer'] as const;
export const CURRENCIES = ['USD', 'CNY', 'SAR', 'SDG'] as const;
/** Statuses where the customer may still change the packing list. */
export const PACKING_EDITABLE = ['draft', 'awaiting_pricing', 'under_review', 'needs_action'];

export const id = z.coerce.number().int().positive();
export const opt = z.string().trim().max(2000).optional().transform((v) => v || undefined);
export const short = z.string().trim().max(200).optional().transform((v) => v || undefined);
export const uuidOpt = z.string().uuid().optional().or(z.literal('').transform(() => undefined));
export const money = z.coerce.number().min(0).max(1e11).optional();
export const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
export const flag = z.string().optional().transform((v) => v === 'on' || v === 'yes' || v === '1');
/** Fields every request form sends. prohibitedAck = the customer ticked "I checked the prohibited goods list". */
export const base = { intent: z.enum(['draft', 'submit']), idempotencyKey: z.string().uuid(), notes: opt, prohibitedAck: flag };
export type Need = (cond: boolean, path: (string | number)[] | string, code: string) => void;
export const needer = (ctx: z.RefinementCtx): Need => (cond, path, code) => {
  if (!cond) ctx.addIssue({ code: 'custom', path: Array.isArray(path) ? path : [path], message: code });
};

/** Shipping request. Rules depend on earlier answers, so they are checked in superRefine; `code` maps to a message. */
export const shippingSchema = z
  .object({
    ...base,
    cnCityId: id.optional(),
    destCountry: z.enum(DEST_COUNTRIES),
    destCityId: id.optional(),
    addressId: uuidOpt,
    mode: z.enum(['sea', 'air']).optional(),
    seaMethod: z.enum(['lcl', 'fcl']).optional(),
    delivery: z.enum(['door', 'port', 'airport']).optional(),
    portId: id.optional(),
    containers: z.array(z.object({ type: z.enum(CONTAINER_TYPES), qty: z.number().int().min(1).max(50) })).default([]),
    isConsolidation: z.enum(['yes', 'no']).default('no'),
    supplierCount: z.coerce.number().int().min(1).max(30).default(1),
    cargoDescription: opt,
    // a file id per required document (docs.ts reads them all; the service checks they exist)
    docPurchase: short, docInvoice: short, docOrigin: short, docPacking: short,
    packingMethod: z.enum(PACKING_METHODS).optional(),
    supplierName: opt,
    supplierPhone: opt,
    supplierNotes: opt,
    /** China warehouse receipts to ship on this request (consolidation); comma-separated ids from the form. */
    receiptIds: z.string().optional().transform((v) => [...new Set((v ?? '').split(',').map((x) => x.trim()).filter((x) => /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 100)),
    // paid add-ons from FXL's packing terms (stored in orders.details.addons)
    madeInChinaLabel: flag,
    reinforcedPacking: flag,
    // FXL pays the supplier for the customer: who and how (stored in orders.details.supplierPay)
    ...shippingPayeeShape,
  })
  .superRefine((v, ctx) => {
    const need = needer(ctx);
    if (v.paySupplier === 'yes') checkPayee(shippingPayee(v), need, v.intent !== 'draft', (f) => `sp_${f}`);
    if (v.intent === 'draft') return; // drafts may be incomplete
    need(v.prohibitedAck, 'prohibitedAck', 'prohibited');
    need(!!v.cnCityId, 'cnCityId', 'cnCity');
    need(!!v.destCityId, 'destCityId', 'destCity');
    need(!!v.mode, 'mode', 'mode');
    if (v.mode === 'sea') need(!!v.seaMethod, 'seaMethod', 'seaMethod');
    if (v.mode === 'sea' && v.seaMethod === 'fcl') need(v.containers.length > 0, 'containers', 'containers');
    need(!!v.delivery, 'delivery', 'delivery');
    if (v.delivery === 'port' || v.delivery === 'airport') need(!!v.portId, 'portId', 'port');
    need(!!v.packingMethod, 'packingMethod', 'packing');
    if (v.packingMethod === 'contact') {
      need(!!v.supplierName, 'supplierName', 'supplier');
      need(/^\+?\d{6,20}$/.test((v.supplierPhone ?? '').replace(/[\s().-]/g, '')), 'supplierPhone', 'supplierPhone');
    }
    // the documents that must be there when it is sent (required-docs.ts); without a method only the method itself is asked for
    const sent = { docPurchase: v.docPurchase, docInvoice: v.docInvoice, docOrigin: v.docOrigin, docPacking: v.docPacking };
    for (const k of docsAtSend(v.packingMethod ?? 'contact', v.mode === 'sea' && v.seaMethod === 'lcl')) need(!!sent[DOC_FIELD[k]], DOC_FIELD[k], DOC_FIELD[k]);
  });
export type ShippingInput = z.infer<typeof shippingSchema>;

/** Customs clearance request (importer of record, shipment, goods, delivery after clearance). */
export const customsSchema = z
  .object({
    ...base,
    commercialName: short,
    crNumber: z.string().trim().max(30).optional().transform((v) => v?.replace(/\s/g, '') || undefined),
    taxNumber: z.string().trim().max(30).optional().transform((v) => v?.replace(/\s/g, '') || undefined),
    exportCountry: z.enum(['CN', 'AE', 'OTHER']).default('CN'),
    importCountry: z.enum(HOME_COUNTRIES).default('SA'), // FXL clears customs itself only in Saudi Arabia and Sudan
    mode: z.enum(['sea', 'air', 'land']).optional(),
    portId: id.optional(),
    blNo: z.string().trim().max(60).optional().transform((v) => v || undefined),
    arrivalDate: dateStr,
    goodsDescription: opt,
    goodsValue: money,
    currency: z.enum(CURRENCIES).default('USD'),
    needsDelivery: z.enum(['yes', 'no']).default('no'),
    addressId: uuidOpt,
  })
  .superRefine((v, ctx) => {
    const need = needer(ctx);
    // format checks apply to drafts too, so a wrong number is caught early
    if (v.importCountry === 'SA' && v.crNumber) need(/^\d{10}$/.test(v.crNumber), 'crNumber', 'crFormat');
    if (v.importCountry === 'SA' && v.taxNumber) need(/^3\d{13}3$/.test(v.taxNumber), 'taxNumber', 'vatFormat');
    if (v.intent === 'draft') return;
    need(v.prohibitedAck, 'prohibitedAck', 'prohibited');
    need(!!v.commercialName, 'commercialName', 'commercialName');
    need(!!v.crNumber, 'crNumber', 'crNumber');
    need(!!v.mode, 'mode', 'mode');
    if (v.mode === 'sea' || v.mode === 'air') need(!!v.portId, 'portId', 'port');
    need(!!v.arrivalDate, 'arrivalDate', 'arrivalDate');
    need(!!v.goodsDescription, 'goodsDescription', 'goodsDescription');
    need(!!v.goodsValue, 'goodsValue', 'goodsValue');
    if (v.needsDelivery === 'yes') need(!!v.addressId, 'addressId', 'deliveryAddress');
  });
export type CustomsInput = z.infer<typeof customsSchema>;

const purchaseItem = z.object({
  name: z.string().trim().max(200).default(''),
  description: z.string().trim().max(1000).default(''),
  productUrl: z.string().trim().max(1000).default(''),
  qty: z.coerce.number().int().min(1).max(1_000_000).default(1),
  targetPrice: z.union([z.literal(''), z.coerce.number().min(0).max(1e9)]).optional(),
  imageFileId: z.string().uuid().optional().or(z.literal('').transform(() => undefined)),
});

/** Buy on behalf: products, budget, destination and service options. */
export const purchaseSchema = z
  .object({
    ...base,
    items: z.array(purchaseItem).max(20).default([]),
    budget: money,
    currency: z.enum(CURRENCIES).default('USD'),
    destCountry: z.enum(DEST_COUNTRIES).default('SA'),
    destCityId: id.optional(),
    needShipping: flag,
    inspection: flag,
  })
  .superRefine((v, ctx) => {
    const need = needer(ctx);
    v.items.forEach((it, i) => { if (it.productUrl) need(/^https?:\/\/\S+$/i.test(it.productUrl), ['items', i, 'productUrl'], 'itemUrl'); });
    if (v.intent === 'draft') return;
    need(v.prohibitedAck, 'prohibitedAck', 'prohibited');
    const filled = v.items.filter((it) => it.name || it.productUrl || it.description);
    need(filled.length > 0, 'items', 'items');
    v.items.forEach((it, i) => {
      if (!it.name && !it.productUrl && !it.description) return; // empty rows are dropped
      need(!!it.name, ['items', i, 'name'], 'itemName');
      need(!!(it.productUrl || it.description), ['items', i, 'productUrl'], 'itemRef');
    });
    if (v.needShipping) need(!!v.destCityId, 'destCityId', 'destCity');
  });
export type PurchaseInput = z.infer<typeof purchaseSchema>;

/** Domestic transport inside one of TRANSPORT_COUNTRIES. `today` (YYYY-MM-DD) is passed in so the date check is testable. */
export const transportSchema = (today: string) => z
  .object({
    ...base,
    country: z.enum(TRANSPORT_COUNTRIES).default('SA'),
    fromCityId: id.optional(),
    toCityId: id.optional(),
    pickupAddress: opt,
    dropoffAddressId: uuidOpt,
    dropoffText: opt,
    vehicleType: z.enum(VEHICLES).optional(),
    cargoDescription: opt,
    pieces: z.coerce.number().int().min(1).max(100_000).optional(),
    weightKg: z.coerce.number().min(0).max(100_000).optional(),
    cbm: z.coerce.number().min(0).max(10_000).optional(),
    pickupDate: dateStr,
  })
  .superRefine((v, ctx) => {
    const need = needer(ctx);
    if (v.pickupDate) need(v.pickupDate >= today, 'pickupDate', 'pastDate');
    if (v.intent === 'draft') return;
    need(v.prohibitedAck, 'prohibitedAck', 'prohibited');
    need(!!v.fromCityId, 'fromCityId', 'fromCity');
    need(!!v.toCityId, 'toCityId', 'toCity');
    need(!!v.pickupAddress, 'pickupAddress', 'pickupAddress');
    need(!!(v.dropoffAddressId || v.dropoffText), 'dropoffText', 'dropoff');
    need(!!v.vehicleType, 'vehicleType', 'vehicle');
    need(!!v.cargoDescription, 'cargoDescription', 'cargoDescription');
    need(!!v.pickupDate, 'pickupDate', 'pickupDate');
  });
export type TransportInput = z.infer<ReturnType<typeof transportSchema>>;

const num = (max: number) => z.union([z.literal(''), z.null(), z.coerce.number().min(0).max(max)]).optional().transform((v) => (v === '' || v == null ? undefined : v));
const packingItem = z.object({
  name: z.string().trim().max(200).default(''),
  hsCode: z.string().trim().max(20).default(''),
  qty: z.coerce.number().int().min(0).max(1_000_000).default(1),
  unitPriceCny: num(1e8),
  imageFileId: z.string().uuid().optional().or(z.literal('').transform(() => undefined)).or(z.null().transform(() => undefined)),
});
const packingCarton = z.object({
  cartons: z.coerce.number().int().min(1).max(100_000),
  grossKg: num(100_000),
  lCm: num(1000),
  wCm: num(1000),
  hCm: num(1000),
  items: z.array(packingItem).max(50).default([]),
});

/** Packing list tool: header + carton rows with the items inside each carton. */
export const packingSchema = z
  .object({
    orderId: z.string().uuid(),
    invoiceNo: z.string().trim().max(60).optional().transform((v) => v || undefined),
    invoiceDate: dateStr.or(z.literal('').transform(() => undefined)),
    shipper: z.string().trim().max(300).optional().transform((v) => v || undefined),
    consignee: z.string().trim().max(300).optional().transform((v) => v || undefined),
    consigneeVat: z.string().trim().max(30).optional().transform((v) => v || undefined),
    cartons: z.array(packingCarton).max(300).default([]),
  })
  .superRefine((v, ctx) => {
    const need = needer(ctx);
    v.cartons.forEach((c, i) => {
      c.items.forEach((it, k) => { if (it.hsCode || it.unitPriceCny || it.imageFileId) need(!!it.name, ['cartons', i, 'items', k, 'name'], 'itemRow'); });
    });
  });
export type PackingInput = z.infer<typeof packingSchema>;

/** Volume of one carton row in cubic metres (cartons × L × W × H). */
export const rowCbm = (c: { cartons?: number | string | null; lCm?: number | string | null; wCm?: number | string | null; hCm?: number | string | null }) =>
  (Number(c.cartons) || 0) * (Number(c.lCm) || 0) * (Number(c.wCm) || 0) * (Number(c.hCm) || 0) / 1_000_000;

// ------------------------------------------------------------------ FXL shipping terms (BUSINESS-LOGIC.md section 5)
/** Air volumetric weight: 1 CBM = 167 kg. */
export const AIR_KG_PER_CBM = 167;
/** Air minimum chargeable weight. */
export const AIR_MIN_KG = 45;
/** Air: any carton side over 1.2 m is refused. */
export const AIR_MAX_SIDE_CM = 120;
/** Sea LCL minimum per order. */
export const SEA_MIN_CBM = 1;

/** Air chargeable weight = the higher of actual and volumetric weight. */
export const chargeableKg = (kg: number, cbm: number) => Math.max(kg, cbm * AIR_KG_PER_CBM);
/** LCL chargeable volume = the higher of actual CBM and weight in kg / 1000. */
export const chargeableCbm = (kg: number, cbm: number) => Math.max(cbm, kg / 1000);

/** Customs categories in a packing list: distinct first two digits (HS chapter) of the item HS codes. */
export function hsChapters(rows: { items: { hsCode?: string | null; name?: string | null }[] }[]) {
  const set = new Set<string>();
  for (const r of rows) for (const it of r.items) {
    const d = (it.hsCode ?? '').replace(/\D/g, '');
    if (it.name !== '' && d.length >= 2) set.add(d.slice(0, 2));
  }
  return [...set].sort();
}

export type PackingRules = { mode: 'sea' | 'air' | null; seaMethod: 'lcl' | 'fcl' | null };

/**
 * Blocking checks on a packing list for the order's mode / method. Returns the first problem as
 * { code, field? } (field = path in the form, e.g. cartons.0.lCm), or null when the list is fine.
 * A list without any measured carton is not checked (the customer may still be filling it in).
 */
export function packingProblem(rules: PackingRules, rows: { cartons: number; grossKg?: number; lCm?: number; wCm?: number; hCm?: number }[]): { code: string; field?: string } | null {
  if (!rules.mode || !rows.length) return null;
  if (rules.mode === 'air') {
    for (const [i, r] of rows.entries())
      for (const d of ['lCm', 'wCm', 'hCm'] as const) if ((r[d] ?? 0) > AIR_MAX_SIDE_CM) return { code: 'airSide', field: `cartons.${i}.${d}` };
  }
  const cbm = rows.reduce((a, r) => a + rowCbm(r), 0);
  const kg = rows.reduce((a, r) => a + r.cartons * (r.grossKg ?? 0), 0);
  if (cbm === 0 && kg === 0) return null;
  if (rules.mode === 'air' && chargeableKg(kg, cbm) < AIR_MIN_KG) return { code: 'airMin' };
  if (rules.mode === 'sea' && rules.seaMethod === 'lcl' && cbm < SEA_MIN_CBM) return { code: 'seaMin' };
  return null;
}
