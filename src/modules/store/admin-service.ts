import 'server-only';
import { and, count, eq, ne } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import type { StoreText } from '@/db/schema/store';
import { err, ok, type Result } from '@/lib/result';
import { audit } from '@/modules/notify';
import { FlowError, type Tx } from '@/modules/quotes/service';
import type { CategoryValues, ProductValues, RequestStatus } from './admin-schema';
import { removeStoreImages } from './images';

const { storeCategories: cats, storeProducts: products, storeQuoteRequests: requests } = s;
type Me = { id: string };

async function run<T>(fn: (tx: Tx) => Promise<T>): Promise<Result<T>> {
  const db = await getDb();
  try {
    return ok(await db.transaction(fn));
  } catch (e) {
    if (e instanceof FlowError) return err(e.code);
    console.error('[store]', e);
    return err('generic');
  }
}

const log = (tx: Tx, me: Me, action: string, entity: string, entityId: string, diff: unknown) => audit(tx, { actorType: 'staff', actorId: me.id, action: `${entity}.${action}`, entity, entityId, diff });
/** Arabic always, the other languages only when typed (the shop falls back to Arabic). */
const textOf = (ar: string, en?: string, zh?: string): StoreText => ({ ar, ...(en ? { en } : {}), ...(zh ? { zh } : {}) });
/** Only what changed: { field: [old, new] }. */
function changes(a: Record<string, unknown>, b: Record<string, unknown>) {
  const same = (x: unknown, y: unknown) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null);
  return Object.fromEntries(Object.keys(b).filter((k) => !same(a[k], b[k])).map((k) => [k, [a[k] ?? null, b[k] ?? null]]));
}

/** A shown product must be reachable: its category is shown with it (a hidden category hides all its products). */
async function showCategoryOf(tx: Tx, me: Me, categoryId: string) {
  const [c] = await tx.update(cats).set({ hidden: false }).where(and(eq(cats.id, categoryId), eq(cats.hidden, true))).returning({ id: cats.id, slug: cats.slug });
  if (c) await log(tx, me, 'show', 'store_category', c.id, { category: c.slug, reason: 'product shown' });
}

// ---------------------------------------------------------------- Categories
const categoryRow = (v: CategoryValues) => ({ slug: v.slug, name: textOf(v.nameAr, v.nameEn, v.nameZh), sort: v.sort, hidden: v.hidden });

export const saveCategory = (me: Me, id: string | null, v: CategoryValues) => run(async (tx) => {
  const [taken] = await tx.select({ id: cats.id }).from(cats).where(and(eq(cats.slug, v.slug), id ? ne(cats.id, id) : undefined)).limit(1);
  if (taken) throw new FlowError('slugTaken');
  const row = categoryRow(v);
  if (!id) {
    const [c] = await tx.insert(cats).values(row).returning({ id: cats.id });
    await log(tx, me, 'create', 'store_category', c.id, row);
    return { id: c.id, created: true };
  }
  const [old] = await tx.select().from(cats).where(eq(cats.id, id)).for('update');
  if (!old) throw new FlowError('notFound');
  const diff = changes(old, row);
  if (Object.keys(diff).length) {
    await tx.update(cats).set({ ...row, updatedAt: new Date() }).where(eq(cats.id, id));
    await log(tx, me, 'update', 'store_category', id, { category: old.slug, changes: diff });
  }
  return { id, created: false };
});

export const setCategoryHidden = (me: Me, id: string, hidden: boolean) => run(async (tx) => {
  const [old] = await tx.select().from(cats).where(eq(cats.id, id)).for('update');
  if (!old) throw new FlowError('notFound');
  if (old.hidden === hidden) return null;
  await tx.update(cats).set({ hidden, updatedAt: new Date() }).where(eq(cats.id, id));
  await log(tx, me, hidden ? 'hide' : 'show', 'store_category', id, { category: old.slug });
  return null;
});

/** A category that still holds products is not deleted: move or delete the products first, or hide the category. */
export const deleteCategory = (me: Me, id: string) => run(async (tx) => {
  const [old] = await tx.select().from(cats).where(eq(cats.id, id)).for('update');
  if (!old) throw new FlowError('notFound');
  const [used] = await tx.select({ n: count() }).from(products).where(eq(products.categoryId, id));
  if (used.n > 0) throw new FlowError('categoryHasProducts');
  await tx.delete(cats).where(eq(cats.id, id));
  await log(tx, me, 'delete', 'store_category', id, { slug: old.slug, name: old.name });
  return null;
});

// ---------------------------------------------------------------- Products
const productRow = (v: ProductValues) => ({
  categoryId: v.categoryId, slug: v.slug, name: textOf(v.nameAr, v.nameEn, v.nameZh),
  summary: v.summaryAr || v.summaryEn ? textOf(v.summaryAr, v.summaryEn) : null,
  brand: v.brand || null, model: v.model || null,
  features: v.featuresAr.length || v.featuresEn.length ? { ar: v.featuresAr, ...(v.featuresEn.length ? { en: v.featuresEn } : {}) } : null,
  specs: v.specsAr.length || v.specsEn.length ? { ar: v.specsAr, ...(v.specsEn.length ? { en: v.specsEn } : {}) } : null,
  images: v.images, catalogUrl: v.catalogUrl || null, internalNote: v.internalNote || null, sort: v.sort, hidden: v.hidden,
});

export async function saveProduct(me: Me, id: string | null, v: ProductValues) {
  let dropped: string[] = [];
  const r = await run(async (tx) => {
    const [cat] = await tx.select({ id: cats.id }).from(cats).where(eq(cats.id, v.categoryId)).limit(1);
    if (!cat) throw new FlowError('noCategory');
    const [taken] = await tx.select({ id: products.id }).from(products).where(and(eq(products.slug, v.slug), id ? ne(products.id, id) : undefined)).limit(1);
    if (taken) throw new FlowError('slugTaken');
    const row = productRow(v);
    const stamp = { updatedAt: new Date(), updatedBy: me.id };
    if (!id) {
      const [p] = await tx.insert(products).values({ ...row, ...stamp }).returning({ id: products.id });
      await log(tx, me, 'create', 'store_product', p.id, { slug: row.slug, name: row.name, categoryId: row.categoryId, hidden: row.hidden, images: row.images.length });
      if (!row.hidden) await showCategoryOf(tx, me, row.categoryId);
      return { id: p.id, created: true, changed: 1 };
    }
    const [old] = await tx.select().from(products).where(eq(products.id, id)).for('update');
    if (!old) throw new FlowError('notFound');
    const diff = changes(old, row);
    if (!row.hidden) await showCategoryOf(tx, me, row.categoryId);
    if (Object.keys(diff).length) {
      await tx.update(products).set({ ...row, ...stamp }).where(eq(products.id, id));
      await log(tx, me, 'update', 'store_product', id, { product: old.slug, changes: diff });
      dropped = old.images.filter((u) => !row.images.includes(u));
    }
    return { id, created: false, changed: Object.keys(diff).length };
  });
  if (r.ok && dropped.length) await removeStoreImages(dropped); // only after the save went through
  return r;
}

export const setProductHidden = (me: Me, id: string, hidden: boolean) => run(async (tx) => {
  const [old] = await tx.select().from(products).where(eq(products.id, id)).for('update');
  if (!old) throw new FlowError('notFound');
  if (!hidden) await showCategoryOf(tx, me, old.categoryId);
  if (old.hidden === hidden) return null;
  await tx.update(products).set({ hidden, updatedAt: new Date(), updatedBy: me.id }).where(eq(products.id, id));
  await log(tx, me, hidden ? 'hide' : 'show', 'store_product', id, { product: old.slug });
  return null;
});

/** A product customers asked a quote for is kept (their requests point at it): hide it instead. */
export async function deleteProduct(me: Me, id: string) {
  let images: string[] = [];
  const r = await run(async (tx) => {
    const [old] = await tx.select().from(products).where(eq(products.id, id)).for('update');
    if (!old) throw new FlowError('notFound');
    const [used] = await tx.select({ n: count() }).from(requests).where(eq(requests.productId, id));
    if (used.n > 0) throw new FlowError('productHasRequests');
    await tx.delete(products).where(eq(products.id, id));
    await log(tx, me, 'delete', 'store_product', id, { slug: old.slug, name: old.name, brand: old.brand, model: old.model, categoryId: old.categoryId });
    images = old.images;
    return null;
  });
  if (r.ok) await removeStoreImages(images);
  return r;
}

// ---------------------------------------------------------------- Quote requests
/** Sets the status and the staff note of a quote request, and records who handled it and when. */
export const updateRequest = (me: Me, id: string, v: { status: RequestStatus; staffNote: string }) => run(async (tx) => {
  const [old] = await tx.select().from(requests).where(eq(requests.id, id)).for('update');
  if (!old) throw new FlowError('notFound');
  const next = { status: v.status, staffNote: v.staffNote || null };
  const diff = changes(old, next);
  if (!Object.keys(diff).length) return { changed: 0 };
  await tx.update(requests).set({ ...next, handledBy: me.id, handledAt: new Date() }).where(eq(requests.id, id));
  await log(tx, me, 'update', 'store_quote_request', id, { productId: old.productId, customerId: old.customerId, changes: diff });
  return { changed: Object.keys(diff).length };
});
