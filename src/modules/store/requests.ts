import 'server-only';
import { and, count, desc, eq, gt } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, schema as s } from '@/db';
import type { StoreText } from '@/db/schema/store';
import { audit, notifyStaff } from '@/modules/notify';
import { productBySlug } from './catalog';

// Quote requests on store products, the customer's side. The store has no prices: asking for a quote is the only way
// to order. Staff answer the requests on /staff/store/requests.

export const QUOTE_REQUEST_EVENT = 'store.quote_request';
/** Requests one customer may send in 24 hours, over all products. */
const DAILY_LIMIT = 20;

// Messages are keys of storeDict(locale).errors.
export const quoteRequestSchema = z.object({
  slug: z.string().trim().min(1, 'product').max(200, 'product'),
  quantity: z.string().trim().regex(/^\d{1,9}$/, 'quantity').transform(Number).pipe(z.number().int().min(1, 'quantity').max(100_000, 'quantityMax')),
  note: z.string().trim().max(1000, 'note').optional(),
});
export type QuoteRequestInput = z.infer<typeof quoteRequestSchema>;

export type QuoteRequestRow = {
  id: string; quantity: number; note: string | null; status: string; createdAt: Date;
  product: { slug: string; name: StoreText; hidden: boolean };
};

type Outcome = { ok: true; id: string } | { ok: false; code: 'product' | 'open' | 'tooMany'; field?: string };

/**
 * A signed-in customer asks for a quote on a visible product. One open (`new`) request per customer per product,
 * and a daily cap, both checked inside the transaction. Staff are told: the shared staff list (management and
 * support / sales), and the customer's own salesperson when the CRM has one. `staff`: the employee who sends it for the
 * customer; no daily cap, and `note` (who entered it) is kept as the internal staff note.
 */
export async function createQuoteRequest(customer: { id: string; fullName: string }, v: QuoteRequestInput, staff?: { id: string; note: string }): Promise<Outcome> {
  const product = await productBySlug(v.slug);
  if (!product) return { ok: false, code: 'product' };
  const db = await getDb();
  return db.transaction(async (tx): Promise<Outcome> => {
    const [dup] = await tx.select({ id: s.storeQuoteRequests.id }).from(s.storeQuoteRequests)
      .where(and(eq(s.storeQuoteRequests.customerId, customer.id), eq(s.storeQuoteRequests.productId, product.id), eq(s.storeQuoteRequests.status, 'new'))).limit(1);
    if (dup) return { ok: false, code: 'open' };
    const [day] = await tx.select({ n: count() }).from(s.storeQuoteRequests)
      .where(and(eq(s.storeQuoteRequests.customerId, customer.id), gt(s.storeQuoteRequests.createdAt, new Date(Date.now() - 86_400_000))));
    if (!staff && Number(day?.n ?? 0) >= DAILY_LIMIT) return { ok: false, code: 'tooMany' };

    const note = v.note || null;
    const [r] = await tx.insert(s.storeQuoteRequests).values({ productId: product.id, customerId: customer.id, quantity: v.quantity, note, status: 'new', staffNote: staff?.note ?? null })
      .returning({ id: s.storeQuoteRequests.id });
    await audit(tx, { actorType: staff ? 'staff' : 'customer', actorId: staff?.id ?? customer.id, action: 'store.quote_request', entity: 'store_quote_request', entityId: r.id, diff: { productId: product.id, product: product.slug, quantity: v.quantity } });

    const payload = {
      requestId: r.id, productId: product.id, productSlug: product.slug, productName: product.name.ar || product.name.en || product.slug,
      count: v.quantity, customerId: customer.id, customerName: customer.fullName, ...(note ? { note: note.slice(0, 300) } : {}),
    };
    await notifyStaff(tx, QUOTE_REQUEST_EVENT, payload, { by: staff?.id }); // the bell: management and the salesperson
    const [c] = await tx.select({ ownerId: s.customers.ownerId }).from(s.customers).where(eq(s.customers.id, customer.id)).limit(1);
    if (c?.ownerId) await notifyStaff(tx, QUOTE_REQUEST_EVENT, { ...payload, staffId: c.ownerId }, { bell: false });
    return { ok: true, id: r.id };
  });
}

/** This customer's requests, newest first; with `productId`, only the ones on that product. */
export async function customerQuoteRequests(customerId: string, o: { productId?: string; limit?: number } = {}): Promise<QuoteRequestRow[]> {
  const db = await getDb();
  const rows = await db.select({
    id: s.storeQuoteRequests.id, quantity: s.storeQuoteRequests.quantity, note: s.storeQuoteRequests.note, status: s.storeQuoteRequests.status,
    createdAt: s.storeQuoteRequests.createdAt, slug: s.storeProducts.slug, name: s.storeProducts.name,
    productHidden: s.storeProducts.hidden, categoryHidden: s.storeCategories.hidden,
  }).from(s.storeQuoteRequests)
    .innerJoin(s.storeProducts, eq(s.storeProducts.id, s.storeQuoteRequests.productId))
    .innerJoin(s.storeCategories, eq(s.storeCategories.id, s.storeProducts.categoryId))
    .where(and(eq(s.storeQuoteRequests.customerId, customerId), ...(o.productId ? [eq(s.storeQuoteRequests.productId, o.productId)] : [])))
    .orderBy(desc(s.storeQuoteRequests.createdAt)).limit(Math.max(1, Math.min(o.limit ?? 50, 200)));
  return rows.map((r) => ({
    id: r.id, quantity: r.quantity, note: r.note, status: r.status, createdAt: r.createdAt,
    product: { slug: r.slug, name: r.name, hidden: r.productHidden || r.categoryHidden },
  }));
}
