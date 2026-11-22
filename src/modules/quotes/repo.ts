import 'server-only';
import { and, asc, count, desc, eq, ilike, inArray, isNull, or, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getDb, schema as s } from '@/db';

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

export const quotesRepo = {
  /** Every version of the order's quote, newest first, with lines. */
  async versions(orderId: string): Promise<QuoteWithLines[]> {
    const db = await getDb();
    const qs = await db.select().from(s.quotes).where(eq(s.quotes.orderId, orderId)).orderBy(desc(s.quotes.version), desc(s.quotes.id));
    if (!qs.length) return [];
    const lines = await db.select().from(s.quoteLines).where(inArray(s.quoteLines.quoteId, qs.map((q) => q.id))).orderBy(asc(s.quoteLines.id));
    return qs.map((q) => ({ ...q, lines: lines.filter((l) => l.quoteId === q.id) }));
  },

  async invoiceForQuote(quoteId: number) {
    const db = await getDb();
    const [r] = await db.select({ id: s.invoices.id, invoiceNo: s.invoices.invoiceNo }).from(s.invoices).where(eq(s.invoices.quoteId, quoteId)).limit(1);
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
  async staffList(f: { queue: StaffQueue; q?: string; type?: string; page: number; perPage: number }) {
    const db = await getDb();
    const conds: SQL[] = [];
    const statuses = STAFF_QUEUES[f.queue] as readonly string[];
    if (statuses.length) conds.push(inArray(s.orders.status, [...statuses]));
    if (f.type) conds.push(eq(s.orders.type, f.type));
    if (f.q) {
      const like = `%${f.q.replace(/[%_\\]/g, (m) => '\\' + m)}%`;
      conds.push(or(ilike(s.orders.orderNo, like), ilike(s.customers.fullName, like), ilike(s.customers.accountCode, like), ilike(s.customers.companyName, like))!);
    }
    const where = conds.length ? and(...conds) : undefined;
    const [rows, [{ n }]] = await Promise.all([
      db.select({
        id: s.orders.id, orderNo: s.orders.orderNo, type: s.orders.type, status: s.orders.status, updatedAt: s.orders.updatedAt, submittedAt: s.orders.submittedAt,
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
      db.select({ n: count() }).from(s.orders).innerJoin(s.customers, eq(s.customers.id, s.orders.customerId)).where(where),
    ]);
    return { rows, total: n };
  },

  async staffCounts() {
    const db = await getDb();
    return db.select({ status: s.orders.status, n: count() }).from(s.orders).groupBy(s.orders.status);
  },

  async staffDetail(orderId: string) {
    const db = await getDb();
    const [r] = await db.select({ order: s.orders, customer: s.customers }).from(s.orders)
      .innerJoin(s.customers, eq(s.customers.id, s.orders.customerId)).where(eq(s.orders.id, orderId)).limit(1);
    return r ?? null;
  },
};
