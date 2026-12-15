// Loads the first store categories and products into the database named by DATABASE_URL_UNPOOLED / DATABASE_URL.
// A category or product whose slug already exists is left untouched, so it is safe to run again and never
// overwrites what management edited. Usage: node --env-file=.env.staging.local scripts/seed-store.mjs
import fs from 'node:fs';
import pg from 'pg';
import { CATEGORIES, PRODUCTS } from './store-seed/flyers.mjs';

const extra = new URL('./store-seed/catalogs.json', import.meta.url);
const more = fs.existsSync(extra) ? JSON.parse(fs.readFileSync(extra, 'utf8')) : { categories: [], products: [] };
const categories = [...CATEGORIES, ...more.categories];
const products = [...PRODUCTS, ...more.products];

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) throw new Error('Set DATABASE_URL_UNPOOLED or DATABASE_URL');
const db = new pg.Client({ connectionString: url });
await db.connect();
const j = (v) => (v == null ? null : JSON.stringify(v));
try {
  let c = 0, p = 0;
  for (const cat of categories) {
    const res = await db.query(
      'insert into store_categories (slug, name, sort) values ($1,$2,$3) on conflict (slug) do nothing',
      [cat.slug, j(cat.name), cat.sort ?? 0],
    );
    c += res.rowCount;
  }
  const ids = new Map((await db.query('select id, slug from store_categories')).rows.map((r) => [r.slug, r.id]));
  for (const pr of products) {
    const categoryId = ids.get(pr.category);
    if (!categoryId) throw new Error(`unknown category ${pr.category} for ${pr.slug}`);
    const res = await db.query(
      `insert into store_products (category_id, slug, name, summary, brand, model, features, specs, images, catalog_url, internal_note, sort, hidden)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) on conflict (slug) do nothing`,
      [categoryId, pr.slug, j(pr.name), j(pr.summary), pr.brand ?? null, pr.model ?? null, j(pr.features), j(pr.specs),
        j(pr.images ?? []), pr.catalogUrl ?? null, pr.internalNote ?? null, pr.sort ?? 0, pr.hidden ?? false],
    );
    p += res.rowCount;
  }
  console.log(`store: added ${c} categories and ${p} products (${categories.length} and ${products.length} in the files)`);
} finally {
  await db.end();
}
