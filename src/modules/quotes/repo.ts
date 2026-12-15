import 'server-only';
import { and, asc, count, desc, eq, ilike, inArray, isNotNull, isNull, ne, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb, schema as s } from '@/db';
import { qWhere } from '@/lib/search-sql';
import { canMove, ORDER_STATUSES, type OrderStatus } from '@/modules/orders/machine';

const dest = alias(s.cities, 'dest');
const origin = alias(s.cities, 'origin');

export type QuoteRow = typeof s.quotes.$inferSelect;
export type QuoteLine = typeof s.quoteLines.$inferSelect;
export type QuoteWithLines = QuoteRow & { lines: QuoteLine[] };

/** Staff queues: each maps to the statuses it shows. */
export const STAFF_QUEUES = {
  awaiting_pricing: ['awaiting_pricing'],
  under_review: ['under_review'],
  needs_action: ['needs_action'],
  quote_ready: ['quote_ready'],
  active: ['accepted', 'processing'],
  all: [] as string[],
} as const;
export type StaffQueue = keyof typeof STAFF_QUEUES;

/** Order statuses in which staff may send (or revise) a quote. */
export const QUOTABLE: OrderStatus[] = ORDER_STATUSES.filter((st) => st === 'quote_ready' || canMove(st, 'quote_ready', 'staff'));

/** A quote waiting for management: never shown to the customer. */
const awaitingApproval = and(eq(s.quotes.status, 'pending'), eq(s.quotes.approval, 'pending'));

export const quotesRepo = {
  /**
   * Every version of the order's quote, newest first, with lines.
   * `customer`: only what reached the customer (nothing waiting for, or refused by, management).
   */
  async versions(orderId: string, o: { customer?: boolean } = {}): Promise<QuoteWithLines[]> {
    const db = await getDb();
    const qs = await db.select().from(s.quotes)
      .where(and(eq(s.quotes.orderId, orderId), o.customer ? and(ne(s.quotes.status, 'pending'), notInArray(s.quotes.approval, ['pending', 'rejected'])) : undefined))
      .orderBy(desc(s.quotes.version), desc(s.quotes.id));
    if (!qs.length) return [];
    const lines = await db.select().from(s.quoteLines).where(inArray(s.quoteLines.quoteId, qs.map((q) => q.id))).orderBy(asc(s.quoteLines.id));
    return qs.map((q) => ({ ...q, lines: lines.filter((l) => l.quoteId === q.id) }));
  },

  /** The quote's invoice once it was sent to the customer. */
  async invoiceForQuote(quoteId: number) {
    const db = await getDb();
    const [r] = await db.select({ id: s.invoices.id, invoiceNo: s.invoices.invoiceNo }).from(s.invoices).where(and(eq(s.invoices.quoteId, quoteId), ne(s.invoices.status, 'draft'))).limit(1);
    return r ?? null;
  },

  /** Order row owned by the customer (or any order when customerId is null = staff). */
  async order(orderId: string, customerId: string | null) {
    const db = await getDb();
    const [o] = await db.select().from(s.orders)
      .where(customerId ? and(eq(s.orders.id, orderId), eq(s.orders.customerId, customerId)) : eq(s.orders.id, orderId)).limit(1);
    return o ?? null;
  },

  async history(orderId: string) {
    const db = await getDb();
    return db.select().from(s.orderStatusHistory).where(eq(s.orderStatusHistory.orderId, orderId)).orderBy(asc(s.orderStatusHistory.createdAt), asc(s.orderStatusHistory.id));
  },

  /** Detail rows used to check that a draft is complete before it is sent for pricing. */
  async draftParts(orderId: string) {
    const db = await getDb();
    const [ship, containers, suppliers, customs, purchase, items, transport, order, invoiceFiles, receipts] = await Promise.all([
      db.select().from(s.shippingDetails).where(eq(s.shippingDetails.orderId, orderId)),
      db.select({ n: count() }).from(s.orderContainers).where(eq(s.orderContainers.orderId, orderId)),
      db.select({ n: count() }).from(s.orderSuppliers).where(eq(s.orderSuppliers.orderId, orderId)),
      db.select().from(s.customsDetails).where(eq(s.customsDetails.orderId, orderId)),
      db.select().from(s.purchaseDetails).where(eq(s.purchaseDetails.orderId, orderId)),
      db.select({ n: count() }).from(s.purchaseItems).where(eq(s.purchaseItems.orderId, orderId)),
      db.select().from(s.transportDetails).where(eq(s.transportDetails.orderId, orderId)),
      db.select({ details: s.orders.details }).from(s.orders).where(eq(s.orders.id, orderId)),
      db.select({ n: count() }).from(s.files).where(and(eq(s.files.orderId, orderId), eq(s.files.kind, 'supplier_invoice'), isNull(s.files.deletedAt))),
      db.select({ n: count() }).from(s.warehouseReceipts).where(eq(s.warehouseReceipts.orderId, orderId)),
    ]);
    return {
      ship: ship[0] ?? null, containers: containers[0].n, suppliers: suppliers[0].n, customs: customs[0] ?? null,
      purchase: purchase[0] ?? null, items: items[0].n, transport: transport[0] ?? null,
      details: order[0]?.details ?? null, invoiceFiles: invoiceFiles[0].n, receipts: receipts[0].n,
    };
  },

  // ------------------------------------------------------------ staff console
  /** `ownerId`: the signed-in sales employee, who only gets orders of their own customers. */
  async staffList(f: { queue: StaffQueue; q?: string; type?: string; source?: 'portal' | 'staff'; page: number; perPage: number; ownerId?: string | null }) {
    const db = await getDb();
    const conds: SQL[] = [];
    if (f.ownerId) conds.push(eq(s.customers.ownerId, f.ownerId));
    const statuses = STAFF_QUEUES[f.queue] as readonly string[];
    if (statuses.length) conds.push(inArray(s.orders.status, [...statuses]));
    if (f.type) conds.push(eq(s.orders.type, f.type));
    // who entered the order: the customer in the portal, or FXL staff on the customer's behalf
    if (f.source) conds.push(f.source === 'staff' ? isNotNull(s.orders.createdByStaffId) : isNull(s.orders.createdByStaffId));
    // the search box: order no., customer name / account code / company / mobile, and what the goods are
    const hit = qWhere(f.q, [s.orders.orderNo, s.customers.fullName, s.customers.accountCode, s.customers.companyName, s.shippingDetails.cargoDescription], { phone: [s.customers.phone] });
    if (hit) conds.push(hit);
    const where = conds.length ? and(...conds) : undefined;
    const [rows, [{ n }]] = await Promise.all([
      db.select({
        id: s.orders.id, orderNo: s.orders.orderNo, type: s.orders.type, status: s.orders.status, updatedAt: s.orders.updatedAt, submittedAt: s.orders.submittedAt,
        byStaff: sql<boolean>`${s.orders.createdByStaffId} is not null`,
        customerName: s.customers.fullName, accountCode: s.customers.accountCode, company: s.customers.companyName,
        originAr: origin.nameAr, originEn: origin.nameEn, destAr: dest.nameAr, destEn: dest.nameEn, mode: s.shippingDetails.mode,
      })
        .from(s.orders)
        .innerJoin(s.customers, eq(s.customers.id, s.orders.customerId))
        .leftJoin(s.shippingDetails, eq(s.shippingDetails.orderId, s.orders.id))
        .leftJoin(origin, eq(origin.id, s.shippingDetails.cnCityId))
        .leftJoin(dest, eq(dest.id, s.shippingDetails.destCityId))
        .where(where)
        .orderBy(f.queue === 'all' ? desc(s.orders.updatedAt) : asc(s.orders.updatedAt))
        .limit(f.perPage)
        .offset((f.page - 1) * f.perPage),
      db.select({ n: count() }).from(s.orders).innerJoin(s.customers, eq(s.customers.id, s.orders.customerId))
        .leftJoin(s.shippingDetails, eq(s.shippingDetails.orderId, s.orders.id)).where(where),
    ]);
    return { rows, total: n };
  },

  async staffCounts(ownerId?: string | null) {
    const db = await getDb();
    return db.select({ status: s.orders.status, n: count() }).from(s.orders)
      .innerJoin(s.customers, eq(s.customers.id, s.orders.customerId))
      .where(ownerId ? eq(s.customers.ownerId, ownerId) : undefined).groupBy(s.orders.status);
  },

  /** Order + customer; null when `ownerId` is given and the customer belongs to someone else. */
  async staffDetail(orderId: string, ownerId?: string | null) {
    const db = await getDb();
    const [r] = await db.select({ order: s.orders, customer: s.customers }).from(s.orders)
      .innerJoin(s.customers, eq(s.customers.id, s.orders.customerId))
      .where(and(eq(s.orders.id, orderId), ownerId ? eq(s.customers.ownerId, ownerId) : undefined)).limit(1);
    return r ?? null;
  },

  /** Names of the staff who wrote / approved the given quotes (id → name). */
  async staffNames(ids: (string | null)[]) {
    const list = [...new Set(ids.filter((x): x is string => !!x))];
    if (!list.length) return {} as Record<string, string>;
    const db = await getDb();
    const rows = await db.select({ id: s.staffUsers.id, name: s.staffUsers.name }).from(s.staffUsers).where(inArray(s.staffUsers.id, list));
    return Object.fromEntries(rows.map((r) => [r.id, r.name])) as Record<string, string>;
  },

  // ------------------------------------------------------------ approvals (management)
  /** Quotes waiting for approval (a discount, or a price below the previous quote: `baseTotal` set), oldest first. Orders that can no longer be quoted are left out. */
  async pendingApprovals() {
    const db = await getDb();
    return db.select({
      id: s.quotes.id, version: s.quotes.version, currency: s.quotes.currency, listTotal: s.quotes.listTotal, discount: s.quotes.discount, total: s.quotes.total, baseTotal: s.quotes.baseTotal,
      validUntil: s.quotes.validUntil, createdAt: s.quotes.createdAt, orderId: s.orders.id, orderNo: s.orders.orderNo,
      customerId: s.customers.id, customerName: s.customers.fullName, accountCode: s.customers.accountCode, staffName: s.staffUsers.name,
    })
      .from(s.quotes)
      .innerJoin(s.orders, eq(s.orders.id, s.quotes.orderId))
      .innerJoin(s.customers, eq(s.customers.id, s.orders.customerId))
      .leftJoin(s.staffUsers, eq(s.staffUsers.id, s.quotes.sentBy))
      .where(and(awaitingApproval, inArray(s.orders.status, QUOTABLE)))
      .orderBy(asc(s.quotes.createdAt), asc(s.quotes.id));
  },

  async pendingApprovalCount() {
    const db = await getDb();
    const [[r], [c]] = await Promise.all([
      db.select({ n: count() }).from(s.quotes).innerJoin(s.orders, eq(s.orders.id, s.quotes.orderId)).where(and(awaitingApproval, inArray(s.orders.status, QUOTABLE))),
      db.select({ n: count() }).from(s.approvalRequests).where(eq(s.approvalRequests.status, 'pending')),
    ]);
    return (r?.n ?? 0) + (c?.n ?? 0);
  },

  // ------------------------------------------------------------ credit sale
  /** Credit sale requests waiting for the owner, oldest first, with the order's latest quote the customer received. */
  async pendingCredit() {
    const db = await getDb();
    const latest = (col: 'total' | 'currency') => sql<string | null>`(select q.${sql.raw(col)}::text from quotes q where q.order_id = ${s.orders.id} and q.status <> 'pending' and q.approval not in ('pending','rejected') order by q.version desc limit 1)`;
    return db.select({
      id: s.approvalRequests.id, days: s.approvalRequests.days, reason: s.approvalRequests.reason, createdAt: s.approvalRequests.createdAt,
      orderId: s.orders.id, orderNo: s.orders.orderNo, total: latest('total'), currency: latest('currency'),
      customerId: s.customers.id, customerName: s.customers.fullName, accountCode: s.customers.accountCode, staffName: s.staffUsers.name,
    })
      .from(s.approvalRequests)
      .innerJoin(s.orders, eq(s.orders.id, s.approvalRequests.orderId))
      .innerJoin(s.customers, eq(s.customers.id, s.orders.customerId))
      .leftJoin(s.staffUsers, eq(s.staffUsers.id, s.approvalRequests.requestedBy))
      .where(and(eq(s.approvalRequests.kind, 'credit_sale'), eq(s.approvalRequests.status, 'pending')))
      .orderBy(asc(s.approvalRequests.createdAt));
  },

  /** The order's credit sale requests, newest first (the card on the staff order page). */
  async creditFor(orderId: string) {
    const db = await getDb();
    return db.select({
      id: s.approvalRequests.id, status: s.approvalRequests.status, days: s.approvalRequests.days, reason: s.approvalRequests.reason,
      decisionNote: s.approvalRequests.decisionNote, decidedAt: s.approvalRequests.decidedAt, createdAt: s.approvalRequests.createdAt, staffName: s.staffUsers.name,
    })
      .from(s.approvalRequests).leftJoin(s.staffUsers, eq(s.staffUsers.id, s.approvalRequests.requestedBy))
      .where(and(eq(s.approvalRequests.orderId, orderId), eq(s.approvalRequests.kind, 'credit_sale')))
      .orderBy(desc(s.approvalRequests.createdAt)).limit(5);
  },
};
