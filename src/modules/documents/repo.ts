import 'server-only';
import { and, desc, eq, inArray, isNull, ne, sql, type SQL } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { qWhere } from '@/lib/search-sql';

/** Customer-facing document groups → stored file kinds. */
export const DOC_GROUPS = {
  packing: ['packing'],
  supplier_invoice: ['supplier_invoice', 'purchase_invoice'],
  bl: ['bl'],
  certificate: ['certificate', 'origin', 'acd'],
  receipt: ['receipt'],
  invoice: ['invoice_pdf', 'quote'],
  other: ['product', 'ticket', 'customs', 'other'],
} as const;
export type DocGroup = keyof typeof DOC_GROUPS;
export const DOC_GROUP_KEYS = Object.keys(DOC_GROUPS) as DocGroup[];
/** Kinds a customer may pick when uploading a general document. */
/** What staff may file on an order from its page. */
export const STAFF_DOC_KINDS = ['purchase_invoice', 'supplier_invoice', 'origin', 'packing', 'bl', 'certificate', 'customs', 'other'] as const;
export const UPLOAD_KINDS = ['purchase_invoice', 'supplier_invoice', 'origin', 'packing', 'bl', 'certificate', 'other'] as const;

export const groupOf = (kind: string): DocGroup =>
  DOC_GROUP_KEYS.find((g) => (DOC_GROUPS[g] as readonly string[]).includes(kind)) ?? 'other';


export const documentsRepo = {
  /** Every visible, not deleted file of the customer, newest first. */
  async files(customerId: string, f: { group?: DocGroup; orderId?: string; q?: string }) {
    const db = await getDb();
    const conds: SQL[] = [eq(s.files.customerId, customerId), eq(s.files.visibleToCustomer, 1), isNull(s.files.deletedAt)];
    if (f.group) conds.push(inArray(s.files.kind, [...DOC_GROUPS[f.group]]));
    if (f.orderId) conds.push(eq(s.files.orderId, f.orderId));
    const found = qWhere(f.q, [s.files.name, sql`coalesce(${s.orders.orderNo}, '')`]);
    if (found) conds.push(found);
    return db.select({
      id: s.files.id, name: s.files.name, mime: s.files.mime, size: s.files.size, kind: s.files.kind, createdAt: s.files.createdAt,
      uploadedBy: s.files.uploadedBy, orderId: s.files.orderId, orderNo: s.orders.orderNo,
    }).from(s.files).leftJoin(s.orders, eq(s.orders.id, s.files.orderId)).where(and(...conds)).orderBy(desc(s.files.createdAt)).limit(500);
  },

  /** Issued FXL invoices, listed as documents (they open the printable invoice). */
  async invoices(customerId: string, f: { orderId?: string; q?: string }) {
    const db = await getDb();
    const conds: SQL[] = [eq(s.invoices.customerId, customerId), ne(s.invoices.status, 'void'), ne(s.invoices.status, 'draft')];
    if (f.orderId) conds.push(eq(s.invoices.orderId, f.orderId));
    const found = qWhere(f.q, [s.invoices.invoiceNo, s.orders.orderNo]);
    if (found) conds.push(found);
    return db.select({ id: s.invoices.id, invoiceNo: s.invoices.invoiceNo, issuedAt: s.invoices.issuedAt, orderId: s.invoices.orderId, orderNo: s.orders.orderNo })
      .from(s.invoices).innerJoin(s.orders, eq(s.orders.id, s.invoices.orderId)).where(and(...conds)).orderBy(desc(s.invoices.issuedAt));
  },

  async orders(customerId: string) {
    const db = await getDb();
    return db.select({ id: s.orders.id, orderNo: s.orders.orderNo }).from(s.orders)
      .where(eq(s.orders.customerId, customerId)).orderBy(desc(s.orders.createdAt)).limit(300);
  },

  async ownsOrder(customerId: string, orderId: string) {
    const db = await getDb();
    const [o] = await db.select({ id: s.orders.id }).from(s.orders).where(and(eq(s.orders.id, orderId), eq(s.orders.customerId, customerId))).limit(1);
    return !!o;
  },

  /** Sets kind (and order) on files the customer uploaded. Only the owner's own uploads. */
  async classify(customerId: string, ids: string[], kind: string, orderId: string | null) {
    if (!ids.length) return 0;
    const db = await getDb();
    const rows = await db.update(s.files).set({ kind, ...(orderId ? { orderId } : {}) })
      .where(and(inArray(s.files.id, ids), eq(s.files.customerId, customerId), eq(s.files.uploadedBy, 'customer'), isNull(s.files.deletedAt)))
      .returning({ id: s.files.id });
    return rows.length;
  },
};
