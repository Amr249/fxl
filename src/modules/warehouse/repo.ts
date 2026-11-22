import 'server-only';
import { and, count, desc, eq, ilike, inArray, isNull, or, type SQL } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { RECEIPT_REF } from './schema';

const { warehouseReceipts: wr, customers, orders, files } = schema;

export type ReceiptRow = typeof wr.$inferSelect;
export type Photo = { id: string; name: string; size: number; mime: string; refId: string };

const like = (q: string) => `%${q.replace(/[%_\\]/g, (m) => '\\' + m)}%`;

export const warehouseRepo = {
  async receiptNoExists(no: string) {
    const db = await getDb();
    const [r] = await db.select({ id: wr.id }).from(wr).where(eq(wr.receiptNo, no)).limit(1);
    return !!r;
  },

  /** All receipts of one customer, newest first, with the order number they are reserved / shipped with. */
  async forCustomer(customerId: string) {
    const db = await getDb();
    return db.select({ r: wr, orderNo: orders.orderNo }).from(wr).leftJoin(orders, eq(orders.id, wr.orderId))
      .where(eq(wr.customerId, customerId)).orderBy(desc(wr.receivedAt)).limit(500);
  },

  /** The customer's own receipts among `ids` (any status). */
  async ownByIds(customerId: string, ids: string[]) {
    if (!ids.length) return [];
    const db = await getDb();
    return db.select().from(wr).where(and(eq(wr.customerId, customerId), inArray(wr.id, ids)));
  },

  async forOrder(orderId: string) {
    const db = await getDb();
    return db.select().from(wr).where(eq(wr.orderId, orderId)).orderBy(desc(wr.receivedAt));
  },

  async byId(id: string) {
    const db = await getDb();
    const [r] = await db.select().from(wr).where(eq(wr.id, id)).limit(1);
    return r ?? null;
  },

  /** Photos linked to receipts (files.refType = warehouse_receipt). customerView hides internal files. */
  async photos(receiptIds: string[], opts: { customerView?: boolean } = {}): Promise<Photo[]> {
    if (!receiptIds.length) return [];
    const db = await getDb();
    const rows = await db.select({ id: files.id, name: files.name, size: files.size, mime: files.mime, refId: files.refId }).from(files)
      .where(and(eq(files.refType, RECEIPT_REF), inArray(files.refId, receiptIds), isNull(files.deletedAt), ...(opts.customerView ? [eq(files.visibleToCustomer, 1)] : [])))
      .orderBy(files.createdAt);
    return rows.map((r) => ({ ...r, refId: r.refId ?? '' }));
  },

  /** Staff list with filters (status, search on receipt no / account code / customer name). */
  async staffList(f: { status?: string; q?: string; page: number; size: number }) {
    const db = await getDb();
    const conds: SQL[] = [];
    if (f.status) conds.push(eq(wr.status, f.status));
    if (f.q) {
      const l = like(f.q);
      conds.push(or(ilike(wr.receiptNo, l), ilike(customers.accountCode, l), ilike(customers.fullName, l), ilike(customers.companyName, l), ilike(wr.supplierName, l), ilike(wr.courierTrackingNo, l))!);
    }
    const where = conds.length ? and(...conds) : undefined;
    const [rows, [{ n }]] = await Promise.all([
      db.select({ r: wr, accountCode: customers.accountCode, fullName: customers.fullName, companyName: customers.companyName, orderNo: orders.orderNo })
        .from(wr).innerJoin(customers, eq(customers.id, wr.customerId)).leftJoin(orders, eq(orders.id, wr.orderId))
        .where(where).orderBy(desc(wr.receivedAt)).limit(f.size).offset((f.page - 1) * f.size),
      db.select({ n: count() }).from(wr).innerJoin(customers, eq(customers.id, wr.customerId)).where(where),
    ]);
    return { rows, total: n };
  },

  async statusCounts() {
    const db = await getDb();
    return db.select({ status: wr.status, n: count() }).from(wr).groupBy(wr.status);
  },

  /** Customer picker for the staff form. */
  async findCustomers(q: string) {
    const db = await getDb();
    const l = like(q);
    const digits = q.replace(/\D/g, '');
    return db.select({ id: customers.id, accountCode: customers.accountCode, fullName: customers.fullName, companyName: customers.companyName, phone: customers.phone, country: customers.country })
      .from(customers)
      .where(or(ilike(customers.accountCode, l), ilike(customers.fullName, l), ilike(customers.companyName, l), ilike(customers.email, l), ...(digits.length >= 4 ? [ilike(customers.phone, `%${digits.replace(/^0+/, '')}%`)] : []))!)
      .orderBy(customers.accountCode).limit(10);
  },

  async customer(id: string) {
    const db = await getDb();
    const [c] = await db.select({ id: customers.id, accountCode: customers.accountCode, fullName: customers.fullName, companyName: customers.companyName, phone: customers.phone, country: customers.country })
      .from(customers).where(eq(customers.id, id)).limit(1);
    return c ?? null;
  },
};
