import 'server-only';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { err, ok, type Result } from '@/lib/result';
import { filesByIds } from '@/modules/files/service';
import { audit, notify } from '@/modules/notify';
import { ordersRepo } from '@/modules/orders/repo';
import { createOrder, type Created } from '@/modules/orders/service';
import { REF_TYPE, inspectionRepo } from './repo';
import { REPORT_ORDER_TYPES, type InspectionDetailsData, type InspectionInput, type ReportInput } from './schema';

/** Only the customer's own uploads, not yet linked to an order. */
async function ownUploads(customerId: string, ids: string[]) {
  const rows = await filesByIds([...new Set(ids)]);
  return rows.filter((f) => f.customerId === customerId && f.uploadedBy === 'customer' && !f.orderId).map((f) => f.id);
}

/** New inspection request (draft or sent for pricing). Answers go to orders.details. */
export async function createInspectionOrder(customer: { id: string }, v: InspectionInput, fileIds: string[]): Promise<Created> {
  if (v.supplierCityId) {
    const p = await ordersRepo.places([v.supplierCityId], []);
    if (p.cities.get(v.supplierCityId) !== 'CN') return err('place', undefined, 'supplierCityId');
  }
  const details: InspectionDetailsData = {
    products: v.products, quantity: v.quantity, supplierName: v.supplierName, supplierContact: v.supplierContact,
    supplierCityId: v.supplierCityId, poRef: v.poRef, inspectionType: v.inspectionType, checks: [...new Set(v.checks)], readyDate: v.readyDate,
  };
  const files = await ownUploads(customer.id, fileIds);
  return createOrder(
    customer,
    { type: 'inspection', intent: v.intent, idempotencyKey: v.idempotencyKey, notes: v.notes, prohibitedAck: v.prohibitedAck, details },
    async () => {},
    [{ ids: files, kind: 'other' }],
  );
}

/** Keys of required answers a draft still lacks (for sending a draft from the order page). */
export function inspectionMissing(details: unknown): string[] {
  const d = (details ?? {}) as Partial<InspectionDetailsData>;
  const miss: string[] = [];
  if (!d.products) miss.push('products');
  if (!d.quantity) miss.push('quantity');
  if (!d.supplierName) miss.push('supplierName');
  if (!d.supplierContact) miss.push('supplierContact');
  if (!d.supplierCityId) miss.push('supplierCity');
  if (!d.inspectionType) miss.push('inspectionType');
  if (!d.checks?.length) miss.push('checks');
  if (!d.readyDate) miss.push('readyDate');
  return miss;
}

/** Statuses where a report can be written (not before the request is sent, not after it was cancelled). */
export const reportAllowed = (type: string, status: string) =>
  (REPORT_ORDER_TYPES as readonly string[]).includes(type) && !['draft', 'cancelled'].includes(status);

/**
 * Staff adds an inspection report. Photos must be staff uploads on this order that are not linked yet;
 * they become visible to the customer and point at the report (files.ref_type / ref_id).
 */
export async function addInspectionReport(staffId: string, v: ReportInput): Promise<Result<{ id: number }>> {
  const o = await inspectionRepo.order(v.orderId);
  if (!o) return err('notFound');
  if (!(REPORT_ORDER_TYPES as readonly string[]).includes(o.type)) return err('type');
  if (!reportAllowed(o.type, o.status)) return err('state');
  const photos = (await filesByIds([...new Set(v.photos)]))
    .filter((f) => f.orderId === o.id && f.uploadedBy === 'staff' && !f.refType).map((f) => f.id);

  const db = await getDb();
  try {
    const id = await db.transaction(async (tx) => {
      const [r] = await tx.insert(s.inspectionReports).values({
        orderId: o.id, result: v.result, summary: v.summary, checkedQty: v.checkedQty ?? null, defectQty: v.defectQty ?? null,
        inspectedAt: new Date(`${v.inspectedAt}T12:00:00Z`), createdBy: staffId,
      }).returning({ id: s.inspectionReports.id });
      if (photos.length)
        await tx.update(s.files).set({ refType: REF_TYPE, refId: String(r.id), visibleToCustomer: 1, customerId: o.customerId })
          .where(and(inArray(s.files.id, photos), eq(s.files.orderId, o.id), isNull(s.files.refType)));
      await audit(tx, { actorType: 'staff', actorId: staffId, action: 'inspection.report', entity: 'order', entityId: o.id, diff: { reportId: r.id, result: v.result, checkedQty: v.checkedQty, defectQty: v.defectQty, photos: photos.length } });
      await notify(tx, o.customerId, 'inspection.report', { orderId: o.id, orderNo: o.orderNo, result: v.result, reportId: r.id }, { by: staffId });
      await tx.update(s.orders).set({ updatedAt: new Date() }).where(eq(s.orders.id, o.id));
      return r.id;
    });
    return ok({ id });
  } catch (e) {
    console.error('[inspection]', e);
    return err('generic');
  }
}
