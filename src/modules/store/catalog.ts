import 'server-only';
import { and, asc, count, eq, sql } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import type { StoreSpec, StoreText } from '@/db/schema/store';

// What customers and the website may read of the store: only categories and products that are not hidden,
// and a product only when its category is visible too. Editing is management's (admin-*.ts).

export type CatalogCategory = { id: string; slug: string; name: StoreText };
export type CatalogProduct = {
  id: string; slug: string; name: StoreText; summary: StoreText | null; brand: string | null; model: string | null;
  features: { ar: string[]; en?: string[] } | null; specs: { ar: StoreSpec[]; en?: StoreSpec[] } | null;
  images: string[]; catalogUrl: string | null;
  category: { slug: string; name: StoreText };
};

const productCols = {
  id: s.storeProducts.id, slug: s.storeProducts.slug, name: s.storeProducts.name, summary: s.storeProducts.summary,
  brand: s.storeProducts.brand, model: s.storeProducts.model, features: s.storeProducts.features, specs: s.storeProducts.specs,
  images: s.storeProducts.images, catalogUrl: s.storeProducts.catalogUrl,
  categorySlug: s.storeCategories.slug, categoryName: s.storeCategories.name,
};
type Row = Omit<CatalogProduct, 'category'> & { categorySlug: string; categoryName: StoreText };
const visible = and(eq(s.storeProducts.hidden, false), eq(s.storeCategories.hidden, false));
/** Only addresses inside this site are shown (see the schema: /brand/store/… or /api/public/store/image/…). */
const safeImages = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && /^\/(?!\/)/.test(x)) : []);
const safeUrl = (v: string | null) => (v && /^(https?:\/\/|\/(?!\/))/i.test(v.trim()) ? v.trim() : null);
const shape = (r: Row): CatalogProduct => ({
  id: r.id, slug: r.slug, name: r.name, summary: r.summary, brand: r.brand, model: r.model, features: r.features, specs: r.specs,
  images: safeImages(r.images), catalogUrl: safeUrl(r.catalogUrl), category: { slug: r.categorySlug, name: r.categoryName },
});

/** Visible categories, in the order management set. */
export async function visibleCategories(): Promise<CatalogCategory[]> {
  const db = await getDb();
  return db.select({ id: s.storeCategories.id, slug: s.storeCategories.slug, name: s.storeCategories.name })
    .from(s.storeCategories).where(eq(s.storeCategories.hidden, false))
    .orderBy(asc(s.storeCategories.sort), asc(sql`${s.storeCategories.name}->>'ar'`));
}

/**
 * Visible products by sort then name. `category` = a category slug; `q` = words looked for in the name (any language),
 * the brand and the model. The catalogue is small, so the search runs here and not in SQL.
 */
export async function visibleProducts(f: { category?: string; q?: string } = {}): Promise<CatalogProduct[]> {
  const db = await getDb();
  const rows = await db.select(productCols).from(s.storeProducts)
    .innerJoin(s.storeCategories, eq(s.storeCategories.id, s.storeProducts.categoryId))
    .where(and(visible, ...(f.category ? [eq(s.storeCategories.slug, f.category)] : [])))
    .orderBy(asc(s.storeProducts.sort), asc(sql`${s.storeProducts.name}->>'ar'`));
  const words = (f.q ?? '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  const list = rows.map(shape);
  if (!words.length) return list;
  return list.filter((p) => {
    const hay = [p.name.ar, p.name.en, p.name.zh, p.brand, p.model].filter(Boolean).join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/**
 * One page of the catalogue for the customer's store, with how many products match. Without search words the page is cut
 * in SQL; with them the words are matched here (see visibleProducts) and the page is cut from the matches.
 */
export async function visibleProductsPage(f: { category?: string; q?: string; page: number; size: number }): Promise<{ rows: CatalogProduct[]; total: number }> {
  const start = (f.page - 1) * f.size;
  if ((f.q ?? '').trim()) {
    const all = await visibleProducts({ category: f.category, q: f.q });
    return { rows: all.slice(start, start + f.size), total: all.length };
  }
  const db = await getDb();
  const where = and(visible, ...(f.category ? [eq(s.storeCategories.slug, f.category)] : []));
  const [rows, [{ n }]] = await Promise.all([
    db.select(productCols).from(s.storeProducts)
      .innerJoin(s.storeCategories, eq(s.storeCategories.id, s.storeProducts.categoryId))
      .where(where).orderBy(asc(s.storeProducts.sort), asc(sql`${s.storeProducts.name}->>'ar'`), asc(s.storeProducts.id)).limit(f.size).offset(start),
    db.select({ n: count() }).from(s.storeProducts).innerJoin(s.storeCategories, eq(s.storeCategories.id, s.storeProducts.categoryId)).where(where),
  ]);
  return { rows: rows.map(shape), total: n };
}

/** One visible product by its slug; null when unknown or hidden (or its category is hidden). */
export async function productBySlug(slug: string): Promise<CatalogProduct | null> {
  if (!slug || slug.length > 200) return null;
  const db = await getDb();
  const [r] = await db.select(productCols).from(s.storeProducts)
    .innerJoin(s.storeCategories, eq(s.storeCategories.id, s.storeProducts.categoryId))
    .where(and(visible, eq(s.storeProducts.slug, slug))).limit(1);
  return r ? shape(r) : null;
}

// ---------------------------------------------------------------- public feed (the website reads it)
type Text3 = { ar: string; en: string; zh: string };
export type StoreFeed = {
  categories: { slug: string; name: Text3 }[];
  products: {
    slug: string; category: string; name: Text3; summary: Text3 | null; brand: string | null; model: string | null;
    features: { ar: string[]; en: string[] }; specs: { ar: StoreSpec[]; en: StoreSpec[] }; images: string[]; catalogUrl: string | null;
  }[];
};

const filled = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
/** en falls back to ar; zh falls back to en, then ar. */
function text3(t: StoreText): Text3 {
  const ar = filled(t.ar) ? t.ar : '';
  const en = filled(t.en) ? t.en : ar;
  return { ar, en, zh: filled(t.zh) ? t.zh : en };
}
const strings = (v: unknown) => (Array.isArray(v) ? v.filter(filled) : []);
const specLines = (v: unknown): StoreSpec[] => (Array.isArray(v) ? v : [])
  .filter((x): x is StoreSpec => !!x && typeof x === 'object' && filled((x as StoreSpec).label) && filled((x as StoreSpec).value))
  .map((x) => ({ ...(filled(x.group) ? { group: x.group } : {}), label: x.label, value: x.value }));

/** The public feed: visible categories and products only, every language filled, no ids and nothing about staff. */
export async function storeFeed(): Promise<StoreFeed> {
  const [categories, products] = await Promise.all([visibleCategories(), visibleProducts()]);
  return {
    categories: categories.map((c) => ({ slug: c.slug, name: text3(c.name) })),
    products: products.map((p) => {
      const fAr = strings(p.features?.ar), fEn = strings(p.features?.en);
      const sAr = specLines(p.specs?.ar), sEn = specLines(p.specs?.en);
      const summary = p.summary && (filled(p.summary.ar) || filled(p.summary.en) || filled(p.summary.zh)) ? text3(p.summary) : null;
      return {
        slug: p.slug, category: p.category.slug, name: text3(p.name), summary,
        brand: p.brand || null, model: p.model || null,
        features: { ar: fAr, en: fEn.length ? fEn : fAr }, specs: { ar: sAr, en: sEn.length ? sEn : sAr },
        images: p.images, catalogUrl: p.catalogUrl,
      };
    }),
  };
}
