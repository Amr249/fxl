import 'server-only';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';

export const REF_TYPE = 'inspection_report';

export const inspectionRepo = {
  async order(orderId: string) {
    const db = await getDb();
    const [o] = await db.select({ id: s.orders.id, orderNo: s.orders.orderNo, customerId: s.orders.customerId, type: s.orders.type, status: s.orders.status, details: s.orders.details })
      .from(s.orders).where(eq(s.orders.id, orderId)).limit(1);
    return o ?? null;
  },
  async city(id: number) {
    const db = await getDb();
    const [c] = await db.select().from(s.cities).where(eq(s.cities.id, id)).limit(1);
    return c ?? null;
  },
  async reports(orderId: string) {
    const db = await getDb();
    return db.select().from(s.inspectionReports).where(eq(s.inspectionReports.orderId, orderId))
      .orderBy(desc(s.inspectionReports.inspectedAt), desc(s.inspectionReports.id));
  },
  /** Photos of the given reports (customer view: only visible ones). */
  async photos(reportIds: number[], customerView: boolean) {
    if (!reportIds.length) return [];
    const db = await getDb();
    return db.select().from(s.files).where(and(
      eq(s.files.refType, REF_TYPE), inArray(s.files.refId, reportIds.map(String)), isNull(s.files.deletedAt),
      ...(customerView ? [eq(s.files.visibleToCustomer, 1)] : []),
    )).orderBy(s.files.createdAt);
  },
  /** The customer's own uploads on the order that are not linked to a report / payment (the request attachments). */
  async requestFiles(orderId: string, customerView: boolean) {
    const db = await getDb();
    return db.select().from(s.files).where(and(
      eq(s.files.orderId, orderId), eq(s.files.uploadedBy, 'customer'), isNull(s.files.refType), isNull(s.files.deletedAt),
      ...(customerView ? [eq(s.files.visibleToCustomer, 1)] : []),
    )).orderBy(desc(s.files.createdAt));
  },
};
