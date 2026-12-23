import { z } from 'zod';

export const RECEIPT_STATUSES = ['in_stock', 'reserved', 'shipped'] as const;
export type ReceiptStatus = (typeof RECEIPT_STATUSES)[number];
export const RECEIPT_CONDITIONS = ['ok', 'damaged', 'short'] as const;
/** Staff check after arrival: are these the ordered goods, and do they need import permits. Empty = not checked yet. */
export const GOODS_MATCH = ['match', 'mismatch'] as const;
export const PERMITS = ['needed', 'none'] as const;
/** Volume received for the order against its packing list. */
export const CBM_STATES = ['full', 'partial', 'excess'] as const;
export const UNSET = 'unset';
export type CheckFilter = { match?: string; permits?: string; cbm?: string };
export const parseCheck = (p: CheckFilter): CheckFilter => ({
  match: [...GOODS_MATCH, UNSET].find((x) => x === p.match), permits: [...PERMITS, UNSET].find((x) => x === p.permits), cbm: CBM_STATES.find((x) => x === p.cbm),
});
/** refType of the photo rows in `files` (refId = receipt id). */
export const RECEIPT_REF = 'warehouse_receipt';

const text = (max: number) => z.string().trim().max(max).optional().transform((v) => v || undefined);
const dec = (max: number) => z.union([z.literal(''), z.coerce.number().min(0).max(max)]).optional().transform((v) => (v === '' || v == null ? undefined : v));

const pick = <const T extends readonly [string, ...string[]]>(v: T) => z.union([z.literal(''), z.enum(v)]).optional().transform((x) => (x ? (x as T[number]) : null));
const checkFields = { goodsMatch: pick(GOODS_MATCH), matchNote: text(1000), customerReason: text(300), permits: pick(PERMITS) };

export const WAYBILL_MODES = ['sea', 'air'] as const;
const day = z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'receivedOn' }).refine((v) => !Number.isNaN(Date.parse(v)) && Date.parse(v) < Date.now() + 86_400_000, { message: 'receivedOn' })]).optional().transform((v) => v || undefined);
/** The waybill's extra fields; on the receiving form all of them may wait. */
const slipFields = { receivedOn: day, contactPhone: text(40), cartonSizes: text(500), pieces: dec(100_000_000).transform((v) => (v == null ? undefined : Math.round(v))) };
const cartons = z.coerce.number({ message: 'cartons' }).int({ message: 'cartons' }).min(1, { message: 'cartons' }).max(100_000, { message: 'number' });

/** The waybill of a receipt. Required: mark, sea or air, product name, cartons and volume (what the paper slip always has). */
export const waybillSchema = z.object({
  id: z.string().uuid(),
  shippingMark: z.string({ message: 'shippingMark' }).trim().min(1, { message: 'shippingMark' }).max(120),
  mode: z.enum(WAYBILL_MODES, { message: 'mode' }),
  description: z.string({ message: 'description' }).trim().min(1, { message: 'description' }).max(2000),
  cartons, weightKg: dec(1_000_000),
  cbm: z.coerce.number({ message: 'cbm' }).positive({ message: 'cbm' }).max(10_000, { message: 'cbm' }),
  ...slipFields,
});
export type WaybillInput = z.infer<typeof waybillSchema>;

/** Staff form: goods received at the China warehouse for one customer. */
export const receiptSchema = z.object({
  customerId: z.string().uuid({ message: 'customer' }),
  supplierName: text(200),
  courierTrackingNo: text(80),
  description: text(2000),
  cartons,
  weightKg: dec(1_000_000),
  cbm: dec(10_000),
  shippingMark: text(120),
  mode: pick(WAYBILL_MODES),
  ...slipFields,
  condition: z.enum(RECEIPT_CONDITIONS).default('ok'),
  ...checkFields,
  notes: text(2000),
  /** The order these goods were expected for (optional). */
  forOrderId: z.union([z.literal(''), z.string().uuid()]).optional().transform((v) => v || undefined),
});
export type ReceiptInput = z.infer<typeof receiptSchema>;

/** Comma-separated receipt ids from the URL (?receipts=a,b), cleaned. */
export const parseReceiptIds = (raw: string | string[] | undefined) =>
  [...new Set(String(Array.isArray(raw) ? raw.join(',') : raw ?? '').split(',').map((x) => x.trim()).filter((x) => /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 100);

// ---------------------------------------------------------------- operations: matching, photo stages, consolidation
/** Stage a receipt photo was taken at. Photos without a stage row count as 'received'. */
export const PHOTO_KINDS = ['received', 'before_packing', 'after_packing'] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];
export const BATCH_STATUSES = ['open', 'shipped'] as const;
/** Days after an order is accepted before missing goods count as late. */
export const LATE_DAYS = 7;

const uuid = z.string().uuid();
const note = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);

export const conditionSchema = z.object({ id: uuid, condition: z.enum(RECEIPT_CONDITIONS), conditionNote: note(1000) });
export const checkSchema = z.object({ id: uuid, ...checkFields });
export type CheckInput = z.infer<typeof checkSchema>;
export const forOrderSchema = z.object({ id: uuid, orderId: uuid.optional().or(z.literal('')).transform((v) => v || null) });
export const photosSchema = z.object({ id: uuid, kind: z.enum(PHOTO_KINDS) });
export const lineSchema = z.object({
  purchaseItemId: z.coerce.number().int().positive().optional(),
  name: z.string().trim().min(1).max(200),
  qty: z.coerce.number().int().min(0).max(10_000_000),
  condition: z.enum(RECEIPT_CONDITIONS).default('ok'),
  note: note(500),
});
export type LineInput = z.infer<typeof lineSchema>;
export const shipBatchSchema = z.object({ id: uuid, shipmentId: z.coerce.number().int().positive() });
export const statementSchema = z.object({
  customerId: uuid,
  op: z.enum(['ready', 'unready', 'consolidate']),
  ids: z.array(uuid).min(1, { message: 'pick' }).max(1000),
  note: note(1000),
});
