import { z } from 'zod';

export const RECEIPT_STATUSES = ['in_stock', 'reserved', 'shipped'] as const;
export type ReceiptStatus = (typeof RECEIPT_STATUSES)[number];
export const RECEIPT_CONDITIONS = ['ok', 'damaged', 'short'] as const;
/** refType of the photo rows in `files` (refId = receipt id). */
export const RECEIPT_REF = 'warehouse_receipt';

const text = (max: number) => z.string().trim().max(max).optional().transform((v) => v || undefined);
const dec = (max: number) => z.union([z.literal(''), z.coerce.number().min(0).max(max)]).optional().transform((v) => (v === '' || v == null ? undefined : v));

/** Staff form: goods received at the China warehouse for one customer. */
export const receiptSchema = z.object({
  customerId: z.string().uuid({ message: 'customer' }),
  supplierName: text(200),
  courierTrackingNo: text(80),
  description: text(2000),
  cartons: z.coerce.number({ message: 'cartons' }).int({ message: 'cartons' }).min(1, { message: 'cartons' }).max(100_000, { message: 'number' }),
  weightKg: dec(1_000_000),
  cbm: dec(10_000),
  condition: z.enum(RECEIPT_CONDITIONS).default('ok'),
  notes: text(2000),
});
export type ReceiptInput = z.infer<typeof receiptSchema>;

/** Comma-separated receipt ids from the URL (?receipts=a,b), cleaned. */
export const parseReceiptIds = (raw: string | string[] | undefined) =>
  [...new Set(String(Array.isArray(raw) ? raw.join(',') : raw ?? '').split(',').map((x) => x.trim()).filter((x) => /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 100);
