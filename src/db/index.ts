import 'server-only';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import { sql } from 'drizzle-orm';
import * as schema from './schema';
import { CITIES, PORTS } from './seed-data';
import { seedDemo } from './demo-seed';

// Two drivers, one schema:
// - Production: Neon Postgres when DATABASE_URL is set (pooled URL), through node-postgres. On Vercel the pool is
//   attached to the function so idle clients close before it suspends. Migrations run with `npm run db:migrate`
//   (direct URL, DATABASE_URL_UNPOOLED); cities and ports load on first start. SEED_DEMO=1 also loads the demo data.
// - Development: PGlite (real Postgres compiled to WASM, stored in .data/pglite), migrated and seeded on first use.
// Both expose the same Drizzle Postgres API; the type below is the PGlite one for both.

type Db = PgliteDatabase<typeof schema>;
const g = globalThis as unknown as { __fxlDb?: Promise<Db>; __fxlOpenDb?: Db };

async function openNeon(url: string): Promise<Db> {
  const { Pool } = await import('pg');
  const { drizzle } = await import('drizzle-orm/node-postgres');
  const pool = new Pool({ connectionString: url, max: 5 });
  if (process.env.VERCEL) {
    const { attachDatabasePool } = await import('@vercel/functions');
    attachDatabasePool(pool);
  }
  const db = drizzle(pool, { schema }) as unknown as Db;
  g.__fxlOpenDb = db; // usable by file storage while the seeds below run (getDb() would wait on itself)
  await seedReference(db); // one cheap count query per cold start; fills an empty production database
  if (process.env.SEED_DEMO === '1') await seedDemo(db); // demo customer, staff and orders (skips itself when present)
  await bootstrapAdmin(db);
  return db;
}

async function openLocal(): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  const dir = path.join(process.cwd(), '.data');
  mkdirSync(dir, { recursive: true });
  const db = drizzle(new PGlite(path.join(dir, 'pglite')), { schema });
  await migrate(db, { migrationsFolder: path.join(process.cwd(), 'src', 'db', 'migrations') });
  await seedReference(db);
  if (process.env.NODE_ENV !== 'production') await seedDemo(db);
  return db;
}

/** First staff account in production: FXL_ADMIN_EMAIL (and optional FXL_ADMIN_PHONE) becomes admin while no staff exist. */
async function bootstrapAdmin(db: Db) {
  const email = process.env.FXL_ADMIN_EMAIL?.trim().toLowerCase();
  if (!email) return;
  const [{ n }] = (await db.execute(sql`select count(*)::int as n from staff_users`)).rows as { n: number }[];
  if (n === 0) await db.insert(schema.staffUsers).values({ name: 'FXL Admin', email, phone: process.env.FXL_ADMIN_PHONE?.trim() || null, role: 'admin' });
}

/** Cities and ports. Each country is loaded once, so a country added later also reaches an existing database. */
export async function seedReference(db: Db) {
  const have = new Set(((await db.execute(sql`select distinct country from cities`)).rows as { country: string }[]).map((r) => r.country));
  const cities = CITIES.filter(([country]) => !have.has(country));
  const ports = PORTS.filter(([country]) => !have.has(country));
  if (cities.length) await db.insert(schema.cities).values(cities.map(([country, region, nameAr, nameEn]) => ({ country, region, nameAr, nameEn })));
  if (ports.length) await db.insert(schema.ports).values(ports.map(([country, kind, nameAr, nameEn, code]) => ({ country, kind, nameAr, nameEn, code })));
}

export function getDb(): Promise<Db> {
  g.__fxlDb ??= (process.env.DATABASE_URL ? openNeon(process.env.DATABASE_URL) : openLocal()).catch((e) => {
    g.__fxlDb = undefined; // retry on the next request
    throw e;
  });
  return g.__fxlDb;
}

export { schema };
