import 'server-only';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';

export const REF_TYPE = 'supplier_payment';

export const supplierPaymentRepo = {
  async order(orderId: string) {
    const db = await getDb();
    const [o] = await db.select({ id: s.orders.id, orderNo: s.orders.orderNo, customerId: s.orders.customerId, type: s.orders.type, status: s.orders.status, details: s.orders.details })
      .from(s.orders).where(eq(s.orders.id, orderId)).limit(1);
    return o ?? null;
  },
  async payments(orderId: string) {
    const db = await getDb();
    return db.select().from(s.supplierPayments).where(eq(s.supplierPayments.orderId, orderId))
      .orderBy(desc(s.supplierPayments.paidAt), desc(s.supplierPayments.id));
  },
  async receipts(paymentIds: number[], customerView: boolean) {
    if (!paymentIds.length) return [];
    const db = await getDb();
    return db.select().from(s.files).where(and(
      eq(s.files.refType, REF_TYPE), inArray(s.files.refId, paymentIds.map(String)), isNull(s.files.deletedAt),
      ...(customerView ? [eq(s.files.visibleToCustomer, 1)] : []),
    )).orderBy(s.files.createdAt);
  },
  /** The customer's own uploads on the order that are not linked to a payment (supplier invoice and other attachments). */
  async requestFiles(orderId: string, customerView: boolean) {
    const db = await getDb();
    return db.select().from(s.files).where(and(
      eq(s.files.orderId, orderId), eq(s.files.uploadedBy, 'customer'), isNull(s.files.refType), isNull(s.files.deletedAt),
      ...(customerView ? [eq(s.files.visibleToCustomer, 1)] : []),
    )).orderBy(desc(s.files.createdAt));
  },
};
