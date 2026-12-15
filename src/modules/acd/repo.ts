import 'server-only';
import { and, asc, count, desc, eq, inArray, isNull, notInArray, sql, type SQL } from 'drizzle-orm';
import type { PgSelect } from 'drizzle-orm/pg-core';
import { getDb, schema } from '@/db';
import { qWhere } from '@/lib/search-sql';
import { ACD_UNDECIDED, type AcdFilter } from './i18n';

const { acdCertificates: acd, orders, customers, staffUsers, shippingDetails, purchaseDetails, customsDetails, files } = schema;
type Db = Awaited<ReturnType<typeof getDb>>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Conn = Db | Tx;

export const ACD_FILE_CERTIFICATE = 'acd_certificate';
export const ACD_FILE_SUPPORT = 'acd_support';
const CLOSED = ['approved', 'rejected'];
/** Orders where the question is not asked (not sent yet) or no longer matters. */
const ORDER_DONE = ['draft', 'cancelled', 'rejected', 'completed'];

/**
 * true when the order's goods go to Sudan: the destination of a shipping request, of a purchase FXL also ships,
 * the import country of a customs request, or the destination answered on the other request types (orders.details).
 */
const toSudan = sql<boolean>`coalesce(${shippingDetails.destCountry}, case when ${purchaseDetails.needShipping} then ${purchaseDetails.destCountry} end, ${customsDetails.importCountry}, ${orders.details}->>'destCountry', '') = 'SD'`;

export type AcdCert = typeof acd.$inferSelect;

/** Orders going to Sudan that are being worked on and have no certificate row: nobody answered who obtains it. */
const undecidedWhere = () => and(toSudan, isNull(acd.id), notInArray(orders.status, ORDER_DONE));
function undecidedFrom<T extends PgSelect>(q: T) {
  return q.leftJoin(shippingDetails, eq(shippingDetails.orderId, orders.id)).leftJoin(purchaseDetails, eq(purchaseDetails.orderId, orders.id))
    .leftJoin(customsDetails, eq(customsDetails.orderId, orders.id)).leftJoin(acd, eq(acd.orderId, orders.id));
}
/** Search of the ACD list: order number, customer (name, company, account code, phone), and the certificate number. */
const acdQ = (q?: string) => qWhere(q, [orders.orderNo, customers.fullName, customers.companyName, customers.accountCode, acd.certificateNo], { phone: [customers.phone] });
async function undecidedCount(db: Db, q?: string) {
  const [r] = await undecidedFrom(db.select({ n: count() }).from(orders).innerJoin(customers, eq(customers.id, orders.customerId)).$dynamic()).where(and(undecidedWhere(), acdQ(q)));
  return r.n;
}

export const acdRepo = {
  /** The order with what the ACD rules need: who owns the customer, who handles the order, and whether it goes to Sudan. */
  async order(orderId: string, db?: Conn) {
    const c = db ?? await getDb();
    const [o] = await c.select({
      id: orders.id, orderNo: orders.orderNo, status: orders.status, customerId: orders.customerId, assignedStaffId: orders.assignedStaffId,
      ownerId: customers.ownerId, sudan: toSudan,
    }).from(orders).innerJoin(customers, eq(customers.id, orders.customerId))
      .leftJoin(shippingDetails, eq(shippingDetails.orderId, orders.id)).leftJoin(purchaseDetails, eq(purchaseDetails.orderId, orders.id))
      .leftJoin(customsDetails, eq(customsDetails.orderId, orders.id))
      .where(eq(orders.id, orderId)).limit(1);
    return o ?? null;
  },
  async byOrder(orderId: string, db?: Conn) {
    const c = db ?? await getDb();
    const [r] = await c.select({ cert: acd, assignee: staffUsers.name }).from(acd).leftJoin(staffUsers, eq(staffUsers.id, acd.assigneeId)).where(eq(acd.orderId, orderId)).limit(1);
    return r ? { ...r.cert, assignee: r.assignee } : null;
  },
  async get(id: string, db?: Conn) {
    const c = db ?? await getDb();
    const [r] = await c.select().from(acd).where(eq(acd.id, id)).limit(1);
    return r ?? null;
  },
  /** Files of a certificate: the certificate itself and the supporting documents (refType tells them apart). */
  async files(certId: string, opts: { customerView?: boolean } = {}) {
    const db = await getDb();
    return db.select({ id: files.id, name: files.name, size: files.size, mime: files.mime, refType: files.refType, createdAt: files.createdAt }).from(files)
      .where(and(eq(files.refId, certId), isNull(files.deletedAt),
        opts.customerView ? and(eq(files.refType, ACD_FILE_CERTIFICATE), eq(files.visibleToCustomer, 1)) : inArray(files.refType, [ACD_FILE_CERTIFICATE, ACD_FILE_SUPPORT])))
      .orderBy(asc(files.createdAt));
  },
  /** Active operations staff, for the assignee list. */
  async opsStaff() {
    const db = await getDb();
    return db.select({ id: staffUsers.id, name: staffUsers.name }).from(staffUsers).where(and(eq(staffUsers.status, 'active'), eq(staffUsers.role, 'ops'))).orderBy(asc(staffUsers.name));
  },
  /**
   * The list: the undecided orders first (they wait for an answer), then the certificates, newest change first.
   * "open" = undecided + certificates not approved or rejected; a status filter shows certificates only.
   */
  async list(f: { filter: AcdFilter; q?: string; page: number; size: number }) {
    const db = await getDb();
    const withUndecided = f.filter === 'open' || f.filter === 'all' || f.filter === ACD_UNDECIDED;
    const withCerts = f.filter !== ACD_UNDECIDED;
    const where: SQL | undefined = and(f.filter === 'all' ? undefined : f.filter === 'open' ? notInArray(acd.status, CLOSED) : eq(acd.status, f.filter), acdQ(f.q));
    const [uTotal, cTotal] = await Promise.all([
      withUndecided ? undecidedCount(db, f.q) : 0,
      withCerts ? db.select({ n: count() }).from(acd).innerJoin(orders, eq(orders.id, acd.orderId)).innerJoin(customers, eq(customers.id, orders.customerId)).where(where).then((r) => r[0].n) : 0,
    ]);
    const start = (f.page - 1) * f.size;
    const uTake = withUndecided ? Math.max(0, Math.min(f.size, uTotal - start)) : 0;
    const undecided = uTake ? await undecidedFrom(db.select({
      orderId: orders.id, orderNo: orders.orderNo, customer: customers.fullName, accountCode: customers.accountCode, assignee: staffUsers.name, updatedAt: orders.updatedAt,
    }).from(orders).innerJoin(customers, eq(customers.id, orders.customerId)).leftJoin(staffUsers, eq(staffUsers.id, orders.assignedStaffId)).$dynamic())
      .where(and(undecidedWhere(), acdQ(f.q))).orderBy(asc(orders.submittedAt), asc(orders.id)).limit(uTake).offset(start) : [];
    const cTake = withCerts ? f.size - undecided.length : 0;
    const certs = cTake > 0 ? await db.select({
      id: acd.id, orderId: acd.orderId, orderNo: orders.orderNo, customer: customers.fullName, accountCode: customers.accountCode, by: acd.by, status: acd.status,
      assigneeId: acd.assigneeId, assignee: staffUsers.name, updatedAt: acd.updatedAt,
    }).from(acd).innerJoin(orders, eq(orders.id, acd.orderId)).innerJoin(customers, eq(customers.id, orders.customerId))
      .leftJoin(staffUsers, eq(staffUsers.id, acd.assigneeId))
      .where(where).orderBy(desc(acd.updatedAt), asc(acd.id)).limit(cTake).offset(Math.max(0, start - uTotal)) : [];
    const rows: { id: string; orderId: string; orderNo: string; customer: string; accountCode: string; by: string | null; status: string; assigneeId: string | null; assignee: string | null; updatedAt: Date }[] = [
      ...undecided.map((u) => ({ ...u, id: `order-${u.orderId}`, by: null, status: ACD_UNDECIDED, assigneeId: null })),
      ...certs,
    ];
    return { rows, total: uTotal + cTotal };
  },
};

/** Sidebar badge / dashboard number: certificates FXL obtains that are not approved or rejected yet, plus the orders nobody answered. */
export async function acdOpenCount() {
  const db = await getDb();
  const [[r], undecided] = await Promise.all([
    db.select({ n: count() }).from(acd).where(and(eq(acd.by, 'fxl'), notInArray(acd.status, CLOSED))),
    undecidedCount(db),
  ]);
  return r.n + undecided;
}
