import 'server-only';
import { and, eq, gt, inArray, isNull } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { isLcl, type RequiredDoc } from './required-docs';

type Db = Awaited<ReturnType<typeof getDb>>;
type Conn = Db | Parameters<Parameters<Db['transaction']>[0]>[0];

/** Which of `docs` each order still lacks. A packing list filled in with the portal's tool counts as the packing list. */
export async function missingDocsOf(orderIds: string[], docs: readonly RequiredDoc[], conn?: Conn): Promise<Record<string, RequiredDoc[]>> {
  if (!orderIds.length) return {};
  const db = conn ?? await getDb();
  const found = await db.selectDistinct({ orderId: s.files.orderId, kind: s.files.kind }).from(s.files)
    .where(and(inArray(s.files.orderId, orderIds), inArray(s.files.kind, [...docs]), isNull(s.files.deletedAt)));
  const lists = await db.select({ orderId: s.packingLists.orderId }).from(s.packingLists)
    .where(and(inArray(s.packingLists.orderId, orderIds), gt(s.packingLists.totalCartons, 0)));
  const has = new Set([...found.map((f) => `${f.orderId}:${f.kind}`), ...lists.map((l) => `${l.orderId}:packing`)]);
  return Object.fromEntries(orderIds.map((id) => [id, docs.filter((k) => !has.has(`${id}:${k}`))]));
}
/** Whether the order is a shared-container (LCL) sea shipment, which needs the packing list only (see required-docs.ts). */
export async function lclOrder(orderId: string, conn?: Conn) {
  const db = conn ?? await getDb();
  const [d] = await db.select({ mode: s.shippingDetails.mode, seaMethod: s.shippingDetails.seaMethod }).from(s.shippingDetails).where(eq(s.shippingDetails.orderId, orderId)).limit(1);
  return isLcl(d);
}
/** The LCL orders among `orderIds`. */
export async function lclOrders(orderIds: string[]) {
  if (!orderIds.length) return new Set<string>();
  const db = await getDb();
  const rows = await db.select({ id: s.shippingDetails.orderId, mode: s.shippingDetails.mode, seaMethod: s.shippingDetails.seaMethod }).from(s.shippingDetails).where(inArray(s.shippingDetails.orderId, orderIds));
  return new Set(rows.filter(isLcl).map((r) => r.id));
}
export const missingDocs = async (orderId: string, docs: readonly RequiredDoc[], conn?: Conn) => (await missingDocsOf([orderId], docs, conn))[orderId];

/** The ids that are this customer's uploads not yet linked to any order, so a form cannot name a file that does not exist. */
export async function unlinkedFileIds(customerId: string, ids: string[]) {
  if (!ids.length) return new Set<string>();
  const db = await getDb();
  const rows = await db.select({ id: s.files.id }).from(s.files)
    .where(and(inArray(s.files.id, ids), eq(s.files.customerId, customerId), isNull(s.files.orderId), isNull(s.files.deletedAt)));
  return new Set(rows.map((r) => r.id));
}
