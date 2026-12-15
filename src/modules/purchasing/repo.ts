import 'server-only';
import { and, asc, eq, ne } from 'drizzle-orm';
import { getDb, schema } from '@/db';

const { orders, customers, purchaseDetails, purchaseItems, purchaseStageHistory: history, invoices, staffUsers } = schema;
type Db = Awaited<ReturnType<typeof getDb>>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Conn = Db | Tx;

export const purchasingRepo = {
  /** The purchase order with its stage and gate override; null when the order is not a purchase order. */
  async order(orderId: string, db?: Conn) {
    const c = db ?? await getDb();
    const [o] = await c.select({
      id: orders.id, orderNo: orders.orderNo, status: orders.status, customerId: orders.customerId, ownerId: customers.ownerId,
      stage: purchaseDetails.purchaseStage, gateOverrideAt: purchaseDetails.gateOverrideAt,
    }).from(orders).innerJoin(customers, eq(customers.id, orders.customerId)).innerJoin(purchaseDetails, eq(purchaseDetails.orderId, orders.id))
      .where(and(eq(orders.id, orderId), eq(orders.type, 'purchase'))).limit(1);
    return o ?? null;
  },
  /**
   * true when the order's invoice for the products and the commission is paid. That invoice is the one issued from the accepted
   * quote (the first by date if there are several), or the order's first invoice when none came from a quote. An invoice is
   * 'paid' only through payments an accountant recorded or confirmed (modules/billing/service.ts), so paid = confirmed.
   */
  async invoicePaid(orderId: string, db?: Conn) {
    const c = db ?? await getDb();
    const rows = await c.select({ status: invoices.status, quoteId: invoices.quoteId }).from(invoices)
      .where(and(eq(invoices.orderId, orderId), ne(invoices.status, 'void'), ne(invoices.status, 'draft'))).orderBy(asc(invoices.issuedAt));
    const inv = rows.find((r) => r.quoteId != null) ?? rows[0];
    return inv?.status === 'paid';
  },
  async history(orderId: string) {
    const db = await getDb();
    return db.select({ id: history.id, stage: history.stage, at: history.at, note: history.note, by: staffUsers.name }).from(history)
      .leftJoin(staffUsers, eq(staffUsers.id, history.by)).where(eq(history.orderId, orderId)).orderBy(asc(history.at), asc(history.id));
  },
  async items(orderId: string) {
    const db = await getDb();
    return db.select({
      id: purchaseItems.id, name: purchaseItems.name, qty: purchaseItems.qty, productUrl: purchaseItems.productUrl,
      factoryName: purchaseItems.factoryName, unitPrice: purchaseItems.unitPrice, priceCurrency: purchaseItems.priceCurrency,
    }).from(purchaseItems).where(eq(purchaseItems.orderId, orderId)).orderBy(asc(purchaseItems.id));
  },
  async item(id: number, db?: Conn) {
    const c = db ?? await getDb();
    const [r] = await c.select().from(purchaseItems).where(eq(purchaseItems.id, id)).limit(1);
    return r ?? null;
  },
};
