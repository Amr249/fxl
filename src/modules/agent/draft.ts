import 'server-only';
import { inArray } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, schema as s } from '@/db';
import { DEST_COUNTRIES } from '@/lib/countries';
import { ordersRepo } from '@/modules/orders/repo';
import { DOC_FIELD } from '@/modules/orders/required-docs';
import { CONTAINER_TYPES, shippingSchema, type ShippingInput } from '@/modules/orders/schema';
import type { FileGroup } from '@/modules/orders/service';
import { PAY_CURRENCIES, PAY_METHODS } from '@/modules/services/supplier-payment/payee';

// The shipping request the agent fills in with the customer. It holds the same fields as the shipping form and is checked
// by the same schema (orders/schema.ts): what the agent may send is exactly what the form may send. The agent only collects
// and checks; the request is created when the customer presses "Confirm" (app/api/agent/confirm).

/** Documents the customer uploads in the chat, by kind. Set by the upload (app/api/agent/attach), never by the model. */
export const UPLOAD_KINDS = ['packing', 'supplier_invoice', 'purchase_invoice', 'origin', 'supplier_qr', 'bl', 'product'] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];
export type DraftFile = { id: string; name: string };

const str = (max: number) => z.string().trim().max(max);
/** What the model may set. Every field is optional; null clears it. */
export const draftPatch = z.object({
  destCountry: z.enum(DEST_COUNTRIES).nullable(),
  destCityId: z.number().int().positive().nullable(),
  cnCityId: z.number().int().positive().nullable(),
  mode: z.enum(['sea', 'air']).nullable(),
  seaMethod: z.enum(['lcl', 'fcl']).nullable(),
  containers: z.array(z.object({ type: z.enum(CONTAINER_TYPES), qty: z.number().int().min(1).max(50) })).max(10).nullable(),
  delivery: z.enum(['door', 'port', 'airport']).nullable(),
  portId: z.number().int().positive().nullable(),
  cargoDescription: str(2000).nullable(),
  isConsolidation: z.enum(['yes', 'no']).nullable(),
  supplierCount: z.number().int().min(1).max(30).nullable(),
  packingMethod: z.enum(['template', 'contact']).nullable(),
  supplierName: str(200).nullable(),
  supplierPhone: str(200).nullable(),
  supplierNotes: str(2000).nullable(),
  paySupplier: z.enum(['yes', 'no']).nullable(),
  sp_beneficiary: str(200).nullable(),
  sp_method: z.enum(PAY_METHODS).nullable(),
  sp_bankName: str(200).nullable(),
  sp_accountNo: str(60).nullable(),
  sp_swift: str(11).nullable(),
  sp_bankAddress: str(2000).nullable(),
  sp_walletId: str(120).nullable(),
  sp_amount: z.number().min(0).max(1e10).nullable(),
  sp_currency: z.enum(PAY_CURRENCIES).nullable(),
  madeInChinaLabel: z.boolean().nullable(),
  reinforcedPacking: z.boolean().nullable(),
  notes: str(2000).nullable(),
}).partial().strict();
export type DraftPatch = z.infer<typeof draftPatch>;

export type Draft = Omit<DraftPatch, never> & {
  key?: string; files?: Partial<Record<UploadKind, DraftFile[]>>;
  /** Files attached with the clip button, not read yet: read_attached reads them and files each under its kind. */
  inbox?: DraftFile[];
  /** A request other than shipping (services.ts) and its answers; unset = shipping. */
  service?: string; form?: Record<string, unknown>;
};

/** Applies a patch: null removes a field. Uploaded files and the send key are kept as they are. */
export function mergeDraft(d: Draft, p: DraftPatch): Draft {
  const next: Record<string, unknown> = { ...d };
  for (const [k, v] of Object.entries(p)) {
    if (v === null || v === undefined || v === '') delete next[k];
    else next[k] = v;
  }
  return next as Draft;
}

/** The draft as the shipping form would send it. */
function asForm(d: Draft, prohibitedAck: boolean) {
  const files = d.files ?? {};
  const first = (k: UploadKind) => files[k]?.[0]?.id;
  return {
    intent: 'submit', idempotencyKey: d.key, prohibitedAck: prohibitedAck ? 'on' : undefined, notes: d.notes,
    cnCityId: d.cnCityId, destCountry: d.destCountry, destCityId: d.destCityId, mode: d.mode, seaMethod: d.mode === 'sea' ? d.seaMethod : undefined,
    delivery: d.delivery, portId: d.delivery === 'door' ? undefined : d.portId, containers: d.mode === 'sea' && d.seaMethod === 'fcl' ? (d.containers ?? []) : [],
    isConsolidation: d.isConsolidation ?? 'no', supplierCount: d.supplierCount ?? 1, cargoDescription: d.cargoDescription,
    docPurchase: first('purchase_invoice'), docInvoice: first('supplier_invoice'), docOrigin: first('origin'), docPacking: files.packing?.find(f=>/\.xlsx?$/i.test(f.name))?.id,
    packingMethod: d.packingMethod, supplierName: d.supplierName, supplierPhone: d.supplierPhone, supplierNotes: d.supplierNotes,
    madeInChinaLabel: d.madeInChinaLabel ? 'on' : undefined, reinforcedPacking: d.reinforcedPacking ? 'on' : undefined,
    paySupplier: d.paySupplier ?? 'no', sp_beneficiary: d.sp_beneficiary, sp_method: d.sp_method, sp_bankName: d.sp_bankName, sp_accountNo: d.sp_accountNo,
    sp_swift: d.sp_swift, sp_bankAddress: d.sp_bankAddress, sp_walletId: d.sp_walletId, sp_qr: first('supplier_qr'), sp_amount: d.sp_amount, sp_currency: d.sp_currency,
  };
}

/** What each check of the shipping form means, for the model (the form's own error codes). */
const NEED: Record<string, string> = {
  cnCity: 'cnCityId: the pickup city in China', destCity: 'destCityId: the destination city', mode: 'mode: sea or air',
  seaMethod: 'seaMethod: shared container (lcl) or full container (fcl)', containers: 'containers: container type and count (full container)',
  delivery: 'delivery: door to door, port to port or airport to airport', port: 'portId: the arrival port or airport',
  packing: 'packingMethod: the customer fills and uploads the FXL Excel template (template) or FXL contacts the supplier for it (contact)',
  supplierPhone: 'supplierPhone: supplier mobile number, required for supplier contact',
  supplier: 'supplierName: the supplier name (FXL contacts the supplier)',
  docPurchase: 'file: the purchase invoice (ask the customer to upload it)', docInvoice: 'file: the commercial invoice (ask the customer to upload it)',
  docOrigin: 'optional certificate of origin; never require it for pricing', docPacking: 'file: the packing list (ask the customer to upload it)',
  sp_beneficiary: 'sp_beneficiary: who receives the supplier payment', sp_method: 'sp_method: bank, alipay or wechat',
  sp_bankName: 'sp_bankName', sp_accountNo: 'sp_accountNo', sp_swift: 'sp_swift (8 or 11 characters)', sp_walletId: 'sp_walletId or a payment QR picture (upload kind supplier_qr)',
  sp_amount: 'sp_amount: the amount to pay the supplier', sp_swiftFormat: 'sp_swift is not a valid SWIFT code',
};

/** What is still missing before the customer can send it. Empty = complete (the prohibited-goods tick comes with the confirm button). */
export function missing(d: Draft): string[] {
  if (!d.destCountry) return ['destCountry: the destination country (SA, SD, AE, QA, KW or OM)'];
  const p = shippingSchema.safeParse(asForm({ ...d, key: d.key ?? '00000000-0000-4000-8000-000000000000' }, true));
  if (p.success) return [];
  return [...new Set(p.error.issues.map((i) => NEED[i.message] ?? NEED[String(i.path[0])] ?? `${i.path.join('.')}: ${i.message}`))];
}

/** The checked request ready to send, or the first problem. */
export function toInput(d: Draft, prohibitedAck: boolean): { ok: true; input: ShippingInput; docs: FileGroup[] } | { ok: false; code: string } {
  const p = shippingSchema.safeParse(asForm(d, prohibitedAck));
  if (!p.success) return { ok: false, code: p.error.issues[0]?.message ?? 'invalid' };
  const files = d.files ?? {};
  const docs: FileGroup[] = (['purchase_invoice', 'supplier_invoice', 'origin', 'packing', 'bl'] as const satisfies readonly (keyof typeof DOC_FIELD)[])
    .map((k) => ({ ids: k === 'packing' ? (p.data.packingMethod === 'template' && p.data.docPacking ? [p.data.docPacking] : []) : (files[k] ?? []).map((f) => f.id), kind: k }))
    .filter((g) => g.ids.length);
  return { ok: true, input: p.data, docs };
}

/** Cities and ports the model picked must exist and be in the right country. Returns what is wrong, if anything. */
export async function checkPlaces(d: Draft): Promise<string | null> {
  const cityIds = [d.cnCityId, d.destCityId].filter((x): x is number => typeof x === 'number');
  const portIds = typeof d.portId === 'number' ? [d.portId] : [];
  if (!cityIds.length && !portIds.length) return null;
  const { cities, ports } = await ordersRepo.places(cityIds, portIds);
  if (d.cnCityId && cities.get(d.cnCityId) !== 'CN') return 'cnCityId is not a city in China: look it up with find_place';
  if (d.destCityId && cities.get(d.destCityId) !== d.destCountry) return 'destCityId is not a city in the destination country: look it up with find_place';
  if (d.portId) {
    const p = ports.get(d.portId);
    if (!p || p.country !== d.destCountry) return 'portId is not a port in the destination country: look it up with find_place';
    if (d.mode === 'air' && p.kind !== 'air') return 'air freight needs an airport (find_place kind airport)';
    if (d.mode === 'sea' && p.kind === 'air') return 'sea freight needs a sea or dry port (find_place kind port)';
  }
  return null;
}

const COUNTRY: Record<string, { ar: string; en: string }> = {
  SA: { ar: 'السعودية', en: 'Saudi Arabia' }, SD: { ar: 'السودان', en: 'Sudan' }, AE: { ar: 'الإمارات', en: 'UAE' },
  QA: { ar: 'قطر', en: 'Qatar' }, KW: { ar: 'الكويت', en: 'Kuwait' }, OM: { ar: 'عُمان', en: 'Oman' },
};

export type SummaryRow = { label: string; value: string };
/** The request in the customer's words, for the confirm card. */
export async function summary(d: Draft, locale: string): Promise<SummaryRow[]> {
  const ar = locale === 'ar';
  const db = await getDb();
  const cityIds = [d.cnCityId, d.destCityId].filter((x): x is number => typeof x === 'number');
  const [cs, ps] = await Promise.all([
    cityIds.length ? db.select({ id: s.cities.id, ar: s.cities.nameAr, en: s.cities.nameEn }).from(s.cities).where(inArray(s.cities.id, cityIds)) : [],
    d.portId ? db.select({ id: s.ports.id, ar: s.ports.nameAr, en: s.ports.nameEn }).from(s.ports).where(inArray(s.ports.id, [d.portId])) : [],
  ]);
  const name = (rows: { id: number; ar: string; en: string }[], id?: number | null) => { const r = rows.find((x) => x.id === id); return r ? (ar ? r.ar : r.en) : ''; };
  const L = (a: string, e: string) => (ar ? a : e);
  const rows: SummaryRow[] = [];
  const add = (label: string, value?: string | null) => { if (value) rows.push({ label, value }); };
  add(L('دولة الوصول', 'Destination country'), d.destCountry ? (ar ? COUNTRY[d.destCountry].ar : COUNTRY[d.destCountry].en) : null);
  add(L('مدينة الوصول', 'Destination city'), name(cs, d.destCityId));
  add(L('الاستلام في الصين', 'Pickup in China'), name(cs, d.cnCityId));
  add(L('طريقة الشحن', 'Shipping method'), d.mode === 'air' ? L('جوي', 'Air') : d.mode === 'sea' ? (d.seaMethod === 'fcl' ? L('بحري — حاوية كاملة', 'Sea — full container') : d.seaMethod === 'lcl' ? L('بحري — شحن مشترك', 'Sea — shared container') : L('بحري', 'Sea')) : null);
  if (d.mode === 'sea' && d.seaMethod === 'fcl') add(L('الحاويات', 'Containers'), (d.containers ?? []).map((c) => `${c.qty} × ${c.type}`).join('، '));
  add(L('التسليم', 'Delivery'), d.delivery === 'door' ? L('من الباب إلى الباب', 'Door to door') : d.delivery === 'port' ? L('من الميناء إلى الميناء', 'Port to port') : d.delivery === 'airport' ? L('من المطار إلى المطار', 'Airport to airport') : null);
  if (d.delivery !== 'door') add(L('ميناء الوصول', 'Arrival port'), name(ps, d.portId));
  add(L('البضاعة', 'Goods'), d.cargoDescription);
  add(L('قائمة التعبئة', 'Packing list'), d.packingMethod === 'contact' ? L(`فليكس تتواصل مع المورد${d.supplierName ? ` (${d.supplierName})` : ''}`, `FXL contacts the supplier${d.supplierName ? ` (${d.supplierName})` : ''}`) : d.packingMethod === 'template' ? L('مرفوعة من العميل', 'Uploaded by the customer') : null);
  add(L('الدفع للمورد', 'Pay the supplier'), d.paySupplier === 'yes' ? L(`فليكس تدفع للمورد${d.sp_amount ? ` (${d.sp_amount} ${d.sp_currency ?? 'USD'})` : ''}`, `FXL pays the supplier${d.sp_amount ? ` (${d.sp_amount} ${d.sp_currency ?? 'USD'})` : ''}`) : d.paySupplier === 'no' ? L('العميل يدفع بنفسه', 'The customer pays') : null);
  const files = Object.values(d.files ?? {}).flat().map((f) => f.name);
  add(L('الملفات', 'Files'), files.join('، '));
  add(L('ملاحظات', 'Notes'), d.notes);
  return rows;
}
