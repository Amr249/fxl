// Gives a catalogue product its cover when it has no picture yet. Never touches a product that already has pictures,
// so anything management uploaded stays. Usage: node --env-file=.env.<env>.local scripts/store-seed/apply-covers.mjs
import fs from 'node:fs';
import pg from 'pg';
const { products } = JSON.parse(fs.readFileSync(new URL('catalogs.json', import.meta.url), 'utf8'));
const db = new pg.Client({ connectionString: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL });
await db.connect();
try {
  let n = 0;
  for (const p of products.filter((x) => x.images.length)) {
    const r = await db.query(`update store_products set images = $1, internal_note = $3, updated_at = now() where slug = $2 and images = '[]'::jsonb`, [JSON.stringify(p.images), p.slug, p.internalNote]);
    n += r.rowCount;
  }
  console.log('covers added to', n, 'products');
} finally { await db.end(); }
