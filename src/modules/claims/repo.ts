import 'server-only';
import { and, asc, count, desc, eq, inArray, isNull, ne, sql, type SQL } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { PAGE_SIZE } from '@/lib/paging';
import { qWhere } from '@/lib/search-sql';
import { OPEN_CLAIM_STATUSES } from './schema';

const { claims, shipments, orders, customers, files, quotes, invoices, auditLog, staffUsers } = s;

export type ClaimRow = typeof claims.$inferSelect;

const listCols = {
  id: claims.id, claimNo: claims.claimNo, kind: claims.kind, status: claims.status, claimedAmount: claims.claimedAmount,
  decidedAmount: claims.decidedAmount, currency: claims.currency, createdAt: claims.createdAt, updatedAt: claims.updatedAt,
  shipmentId: claims.shipmentId, trackingNo: shipments.trackingNo, orderId: claims.orderId, orderNo: orders.orderNo,
};

/** Waiting for FXL first, then approved (to pay), then final. */
const statusRank = sql`case ${claims.status} when 'submitted' then 0 when 'under_review' then 1 when 'approved' then 2 else 3 end`;

export const claimsRepo = {
  async claimNoExists(no: string) {
    const db = await getDb();
    const [r] = await db.select({ id: claims.id }).from(claims).where(eq(claims.claimNo, no)).limit(1);
    return !!r;
  },

  // ---------------------------------------------------------------- customer
  /** The customer's shipments for the claim form, with any open claim on each. */
  async customerShipments(customerId: string) {
    const db = await getDb();
    const rows = await db.select({
      id: shipments.id, trackingNo: shipments.trackingNo, eta: shipments.eta, stage: shipments.stage, mode: shipments.mode,
      orderId: orders.id, orderNo: orders.orderNo,
    }).from(shipments).innerJoin(orders, eq(orders.id, shipments.orderId))
      .where(eq(orders.customerId, customerId)).orderBy(desc(shipments.createdAt)).limit(200);
    if (!rows.length) return [];
    const open = await db.select({ shipmentId: claims.shipmentId, id: claims.id, claimNo: claims.claimNo }).from(claims)
      .where(and(eq(claims.customerId, customerId), inArray(claims.status, OPEN_CLAIM_STATUSES)));
    const byShipment = new Map(open.map((o) => [o.shipmentId, o]));
    return rows.map((r) => ({ ...r, openClaim: byShipment.get(r.id) ?? null }));
  },

  async shipmentOwned(shipmentId: number, customerId: string) {
    const db = await getDb();
    const [r] = await db.select({ id: shipments.id, trackingNo: shipments.trackingNo, eta: shipments.eta, orderId: orders.id, orderNo: orders.orderNo })
      .from(shipments).innerJoin(orders, eq(orders.id, shipments.orderId))
      .where(and(eq(shipments.id, shipmentId), eq(orders.customerId, customerId))).limit(1);
    return r ?? null;
  },

  /**
   * Shipping cost the 2× cap is based on: the accepted quote of the order, or else the latest invoice (not void).
   * Null when FXL has not priced the order yet.
   */
  async shippingCost(orderId: string): Promise<{ amount: number; currency: string; source: 'quote' | 'invoice' } | null> {
    const db = await getDb();
    const [q] = await db.select({ total: quotes.total, currency: quotes.currency }).from(quotes)
      .where(and(eq(quotes.orderId, orderId), eq(quotes.status, 'accepted'))).orderBy(desc(quotes.version), desc(quotes.createdAt)).limit(1);
    if (q) return { amount: Number(q.total), currency: q.currency, source: 'quote' };
    const [i] = await db.select({ total: invoices.total, currency: invoices.currency }).from(invoices)
      .where(and(eq(invoices.orderId, orderId), ne(invoices.status, 'void'), ne(invoices.status, 'draft'))).orderBy(desc(invoices.issuedAt)).limit(1);
    return i ? { amount: Number(i.total), currency: i.currency, source: 'invoice' } : null;
  },

  async openClaimFor(shipmentId: number) {
    const db = await getDb();
    const [r] = await db.select({ id: claims.id, claimNo: claims.claimNo }).from(claims)
      .where(and(eq(claims.shipmentId, shipmentId), inArray(claims.status, OPEN_CLAIM_STATUSES))).limit(1);
    return r ?? null;
  },

  /** One page of the customer's claims, newest first, with the total for the pager. */
  /** `q` looks in the claim, shipment and order numbers and the description of this customer's own claims only. */
  async listForCustomer(customerId: string, statuses?: string[], page = 1, size = PAGE_SIZE, q?: string) {
    const db = await getDb();
    const where = and(eq(claims.customerId, customerId), ...(statuses ? [inArray(claims.status, statuses)] : []),
      qWhere(q, [claims.claimNo, sql`coalesce(${shipments.trackingNo}, '')`, sql`coalesce(${orders.orderNo}, '')`, claims.description]));
    const [rows, [{ n }]] = await Promise.all([
      db.select(listCols).from(claims)
        .leftJoin(shipments, eq(shipments.id, claims.shipmentId))
        .leftJoin(orders, eq(orders.id, claims.orderId))
        .where(where).orderBy(desc(claims.createdAt), desc(claims.id)).limit(size).offset((page - 1) * size),
      db.select({ n: count() }).from(claims).leftJoin(shipments, eq(shipments.id, claims.shipmentId)).leftJoin(orders, eq(orders.id, claims.orderId)).where(where),
    ]);
    return { rows, total: n };
  },

  async countsForCustomer(customerId: string) {
    const db = await getDb();
    const rows = await db.select({ status: claims.status, n: count() }).from(claims).where(eq(claims.customerId, customerId)).groupBy(claims.status);
    const by = Object.fromEntries(rows.map((r) => [r.status, Number(r.n)])) as Record<string, number>;
    return {
      all: rows.reduce((a, r) => a + Number(r.n), 0),
      open: (by.submitted ?? 0) + (by.under_review ?? 0) + (by.approved ?? 0),
      closed: (by.rejected ?? 0) + (by.paid ?? 0),
    };
  },

  /** The claim with its shipment, only when it belongs to the customer (pass null for staff). */
  async get(id: string, customerId: string | null) {
    const db = await getDb();
    const [r] = await db.select({
      claim: claims, trackingNo: shipments.trackingNo, eta: shipments.eta, stage: shipments.stage, mode: shipments.mode, orderNo: orders.orderNo,
    }).from(claims)
      .leftJoin(shipments, eq(shipments.id, claims.shipmentId))
      .leftJoin(orders, eq(orders.id, claims.orderId))
      .where(and(eq(claims.id, id), ...(customerId ? [eq(claims.customerId, customerId)] : []))).limit(1);
    return r ?? null;
  },

  async files(claimId: string, opts: { customerView?: boolean } = {}) {
    const db = await getDb();
    return db.select({ id: files.id, name: files.name, size: files.size, mime: files.mime, createdAt: files.createdAt }).from(files)
      .where(and(eq(files.refType, 'claim'), eq(files.refId, claimId), isNull(files.deletedAt), ...(opts.customerView ? [eq(files.visibleToCustomer, 1)] : [])))
      .orderBy(asc(files.createdAt));
  },

  /** Only the customer's own live files that are not linked to anything else yet. */
  async validFiles(ids: string[], customerId: string) {
    if (!ids.length) return [];
    const db = await getDb();
    const rows = await db.select({ id: files.id }).from(files)
      .where(and(inArray(files.id, ids), eq(files.customerId, customerId), isNull(files.deletedAt), isNull(files.refType)));
    const okIds = new Set(rows.map((r) => r.id));
    return ids.filter((id) => okIds.has(id));
  },

  // ---------------------------------------------------------------- staff
  /** One page of claims (waiting first), with the total for the pager. */
  async staffList(f: { status?: string; q?: string; page?: number; size?: number }) {
    const size = f.size ?? PAGE_SIZE;
    const db = await getDb();
    const conds: SQL[] = [];
    if (f.status === 'open') conds.push(inArray(claims.status, OPEN_CLAIM_STATUSES));
    else if (f.status) conds.push(eq(claims.status, f.status));
    const found = qWhere(f.q, [claims.claimNo, sql`coalesce(${shipments.trackingNo}, '')`, sql`coalesce(${orders.orderNo}, '')`, customers.fullName, customers.accountCode, sql`coalesce(${customers.companyName}, '')`], { phone: [customers.phone] });
    if (found) conds.push(found);
    const where = conds.length ? and(...conds) : undefined;
    const [rows, [{ n }]] = await Promise.all([
      db.select({ ...listCols, customerId: customers.id, customerName: customers.fullName, accountCode: customers.accountCode }).from(claims)
        .innerJoin(customers, eq(customers.id, claims.customerId))
        .leftJoin(shipments, eq(shipments.id, claims.shipmentId))
        .leftJoin(orders, eq(orders.id, claims.orderId))
        .where(where)
        .orderBy(statusRank, asc(claims.createdAt), asc(claims.id))
        .limit(size).offset(((f.page ?? 1) - 1) * size),
      db.select({ n: count() }).from(claims)
        .innerJoin(customers, eq(customers.id, claims.customerId))
        .leftJoin(shipments, eq(shipments.id, claims.shipmentId))
        .leftJoin(orders, eq(orders.id, claims.orderId))
        .where(where),
    ]);
    return { rows, total: n };
  },

  async staffCounts() {
    const db = await getDb();
    const rows = await db.select({ status: claims.status, n: count() }).from(claims).groupBy(claims.status);
    return Object.fromEntries(rows.map((r) => [r.status, Number(r.n)])) as Record<string, number>;
  },

  async staffDetail(id: string) {
    const db = await getDb();
    const [r] = await db.select({
      claim: claims, trackingNo: shipments.trackingNo, eta: shipments.eta, stage: shipments.stage, mode: shipments.mode, orderNo: orders.orderNo,
      customer: { id: customers.id, fullName: customers.fullName, accountCode: customers.accountCode, companyName: customers.companyName, phone: customers.phone, email: customers.email },
    }).from(claims)
      .innerJoin(customers, eq(customers.id, claims.customerId))
      .leftJoin(shipments, eq(shipments.id, claims.shipmentId))
      .leftJoin(orders, eq(orders.id, claims.orderId))
      .where(eq(claims.id, id)).limit(1);
    return r ?? null;
  },

  /** Audit rows for the claim (created, each status / amount / note change), oldest first. */
  async history(claimId: string) {
    const db = await getDb();
    return db.select({ id: auditLog.id, actorType: auditLog.actorType, action: auditLog.action, diff: auditLog.diff, createdAt: auditLog.createdAt, staffName: staffUsers.name })
      .from(auditLog)
      .leftJoin(staffUsers, and(eq(auditLog.actorType, 'staff'), eq(staffUsers.id, auditLog.actorId)))
      .where(and(eq(auditLog.entity, 'claim'), eq(auditLog.entityId, claimId)))
      .orderBy(asc(auditLog.createdAt), asc(auditLog.id));
  },
};
