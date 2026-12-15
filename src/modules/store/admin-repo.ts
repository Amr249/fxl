import 'server-only';
import { and, asc, count, desc, eq, sql } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { qWhere } from '@/lib/search-sql';
import type { RequestStatus } from './admin-schema';

const { storeCategories: cats, storeProducts: products, storeQuoteRequests: requests, customers, staffUsers } = s;

/** Search columns of a product: its name in every language, brand, model, address name. */
const productCols = [sql`coalesce(${products.name}->>'ar', '')`, sql`coalesce(${products.name}->>'en', '')`, sql`coalesce(${products.name}->>'zh', '')`, products.brand, products.model, products.slug];

// Read side of the store for management: everything, hidden rows included.
export const storeAdminRepo = {
  /** Categories in menu order, each with how many products it holds. */
  async categories() {
    const db = await getDb();
    return db.select({ cat: cats, products: sql<number>`(select count(*)::int from store_products p where p.category_id = store_categories.id)` })
      .from(cats).orderBy(asc(cats.sort), asc(cats.createdAt));
  },

  /** One page of products, with how many match the filter. */
  async products(f: { q?: string; categoryId?: string; hidden?: boolean; page: number; size: number }) {
    const db = await getDb();
    const where = and(qWhere(f.q, productCols), f.categoryId ? eq(products.categoryId, f.categoryId) : undefined, f.hidden === undefined ? undefined : eq(products.hidden, f.hidden));
    const [rows, [{ n }]] = await Promise.all([
      db.select({ product: products, category: cats.name }).from(products).innerJoin(cats, eq(cats.id, products.categoryId))
        .where(where).orderBy(asc(cats.sort), asc(products.sort), desc(products.updatedAt), asc(products.id)).limit(f.size).offset((f.page - 1) * f.size),
      db.select({ n: count() }).from(products).where(where),
    ]);
    return { rows, total: n };
  },

  async product(id: string) {
    const db = await getDb();
    const [p] = await db.select().from(products).where(eq(products.id, id)).limit(1);
    return p ?? null;
  },

  /** How many quote requests a product has (a product with requests is hidden, never deleted). */
  async productRequests(id: string) {
    const db = await getDb();
    const [r] = await db.select({ n: count() }).from(requests).where(eq(requests.productId, id));
    return r?.n ?? 0;
  },

  /** { new: 3, answered: 10, closed: 2 } */
  async requestCounts(): Promise<Record<string, number>> {
    const db = await getDb();
    const rows = await db.select({ status: requests.status, n: count() }).from(requests).groupBy(requests.status);
    return Object.fromEntries(rows.map((r) => [r.status, r.n]));
  },

  /** One page of quote requests, newest first, with the product, the customer and who handled it. */
  async requests(f: { q?: string; status?: RequestStatus; page: number; size: number }) {
    const db = await getDb();
    const where = and(f.status ? eq(requests.status, f.status) : undefined,
      qWhere(f.q, [...productCols, customers.fullName, customers.companyName, customers.accountCode], { phone: [customers.phone] }));
    const [{ n }] = await db.select({ n: count() }).from(requests).innerJoin(products, eq(products.id, requests.productId)).innerJoin(customers, eq(customers.id, requests.customerId)).where(where);
    const rows = await db.select({
      request: requests,
      product: { id: products.id, name: products.name, brand: products.brand, model: products.model, images: products.images },
      customer: { id: customers.id, fullName: customers.fullName, companyName: customers.companyName, phone: customers.phone, accountCode: customers.accountCode },
      handledByName: staffUsers.name,
    }).from(requests)
      .innerJoin(products, eq(products.id, requests.productId))
      .innerJoin(customers, eq(customers.id, requests.customerId))
      .leftJoin(staffUsers, eq(staffUsers.id, requests.handledBy))
      .where(where)
      .orderBy(desc(requests.createdAt), desc(requests.id)).limit(f.size).offset((f.page - 1) * f.size);
    return { rows, total: n };
  },
};
