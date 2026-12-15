import 'server-only';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { getStorage } from './storage';

export const FILE_RULES = {
  maxBytes: 15 * 1024 * 1024,
  // PDF, images, Excel / CSV, Word
  mimes: [
    'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ],
  accept: '.pdf,.jpg,.jpeg,.png,.webp,.heic,.xls,.xlsx,.csv,.doc,.docx',
};

export const FILE_KINDS = ['packing', 'purchase_invoice', 'origin', 'supplier_invoice', 'supplier_qr', 'bl', 'certificate', 'receipt', 'product', 'ticket', 'invoice_pdf', 'quote', 'customs', 'acd', 'other'] as const;
export type FileKind = (typeof FILE_KINDS)[number];

export type FileRow = typeof s.files.$inferSelect;

/** Stores an uploaded file and records it. Throws 'type' or 'size' for bad files. */
export async function saveUpload(o: {
  file: File; customerId: string | null; orderId?: string | null; kind: FileKind;
  uploadedBy: 'customer' | 'staff'; uploaderId: string; visibleToCustomer?: boolean;
}): Promise<FileRow> {
  if (o.file.size > FILE_RULES.maxBytes) throw new Error('size');
  const mime = o.file.type || 'application/octet-stream';
  if (!FILE_RULES.mimes.includes(mime)) throw new Error('type');
  const id = randomUUID();
  const ext = (o.file.name.match(/\.[a-z0-9]{1,5}$/i)?.[0] ?? '').toLowerCase();
  const key = `${o.customerId ?? 'internal'}/${new Date().toISOString().slice(0, 7)}/${id}${ext}`;
  await getStorage().put(key, new Uint8Array(await o.file.arrayBuffer()), mime);
  const db = await getDb();
  const [row] = await db.insert(s.files).values({
    id, customerId: o.customerId, orderId: o.orderId ?? null, kind: o.kind, storageKey: key,
    name: o.file.name.slice(0, 200), mime, size: o.file.size, uploadedBy: o.uploadedBy, uploaderId: o.uploaderId,
    visibleToCustomer: o.visibleToCustomer === false ? 0 : 1,
  }).returning();
  return row;
}

/** File the customer may see (own, visible, not deleted). */
export async function customerFile(id: string, customerId: string) {
  const db = await getDb();
  const [f] = await db.select().from(s.files)
    .where(and(eq(s.files.id, id), eq(s.files.customerId, customerId), eq(s.files.visibleToCustomer, 1), isNull(s.files.deletedAt))).limit(1);
  return f ?? null;
}

export async function anyFile(id: string) {
  const db = await getDb();
  const [f] = await db.select().from(s.files).where(and(eq(s.files.id, id), isNull(s.files.deletedAt))).limit(1);
  return f ?? null;
}

/** Links files uploaded before the order existed (e.g. on the request form) to the order. Only the owner's unlinked files. */
export async function attachToOrder(ids: string[], orderId: string, customerId: string, kind?: FileKind) {
  if (!ids.length) return;
  const db = await getDb();
  await db.update(s.files).set({ orderId, ...(kind ? { kind } : {}) })
    .where(and(inArray(s.files.id, ids), eq(s.files.customerId, customerId), isNull(s.files.orderId)));
}

export async function filesForOrder(orderId: string, opts: { customerView?: boolean } = {}) {
  const db = await getDb();
  return db.select().from(s.files)
    .where(and(eq(s.files.orderId, orderId), isNull(s.files.deletedAt), ...(opts.customerView ? [eq(s.files.visibleToCustomer, 1)] : [])))
    .orderBy(desc(s.files.createdAt));
}

export async function filesByIds(ids: string[]) {
  if (!ids.length) return [];
  const db = await getDb();
  return db.select().from(s.files).where(and(inArray(s.files.id, ids), isNull(s.files.deletedAt)));
}

export async function readFileBytes(f: FileRow) {
  return getStorage().get(f.storageKey);
}

/** Soft delete by the owner (only files not yet reviewed by staff should be offered for deletion in the UI). */
export async function deleteOwnFile(id: string, customerId: string) {
  const db = await getDb();
  await db.update(s.files).set({ deletedAt: new Date() }).where(and(eq(s.files.id, id), eq(s.files.customerId, customerId), eq(s.files.uploadedBy, 'customer')));
}

export const fileUrl = (id: string, download = false) => `/api/files/${id}${download ? '?download=1' : ''}`;
