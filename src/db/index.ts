import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import { sql } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { isTrainingToken, trainingPool } from './training';
import { cache } from 'react';
import * as schema from './schema';
import { CITIES, PORTS } from './seed-data';
import { seedDemo } from './demo-seed';

// Two drivers, one schema:
// - Production: Neon Postgres when DATABASE_URL is set (pooled URL), through node-postgres. On Vercel the pool is
//   attached to the function so idle clients close before it suspends. Migrations run with `npm run db:migrate`
//   (direct URL, DATABASE_URL_UNPOOLED); cities and ports load on first start. Demo data is for local development only.
// - Development: PGlite (real Postgres compiled to WASM, stored in .data/pglite), migrated and seeded on first use.
// - Cloudflare Workers: Neon through the HYPERDRIVE binding. A Worker may not reuse a socket opened by another
//   request, so the pool is opened per request (Hyperdrive keeps the real connections warm) and nothing is seeded
//   at start-up: run `npm run db:migrate` and `npm run db:seed` against the database instead.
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
  await bootstrapAdmin(db);
  return db;
}

async function openLocal(): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  // FXL_DATA_DIR: a separate local database (e.g. to try a change without touching the shared .data)
  const dir = process.env.FXL_DATA_DIR || path.join(process.cwd(), '.data');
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
  // ports have their own check: a country whose cities are already loaded can still get its ports (China's sea ports)
  const havePorts = new Set(((await db.execute(sql`select distinct country from ports`)).rows as { country: string }[]).map((r) => r.country));
  const ports = PORTS.filter(([country]) => !havePorts.has(country));
  if (cities.length) await db.insert(schema.cities).values(cities.map(([country, region, nameAr, nameEn]) => ({ country, region, nameAr, nameEn })));
  if (ports.length) await db.insert(schema.ports).values(ports.map(([country, kind, nameAr, nameEn, code]) => ({ country, kind, nameAr, nameEn, code })));
}

const onWorkers = typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';

async function openWorkers(training: boolean): Promise<Db> {
  const spec = 'cloudflare:workers'; // resolved by the Workers runtime; kept out of the Next.js and Node builds
  const { env } = (await import(/* @vite-ignore */ spec)) as { env: { HYPERDRIVE?: { connectionString: string } } };
  const url = env.HYPERDRIVE?.connectionString ?? process.env.DATABASE_URL;
  if (!url) throw new Error('No database: bind HYPERDRIVE or set DATABASE_URL');
  const { Pool } = await import('pg');
  const { drizzle } = await import('drizzle-orm/node-postgres');
  const pool = new Pool({ connectionString: url, max: 5 });
  return drizzle(training ? trainingPool(pool) : pool, { schema }) as unknown as Db;
}
/** One pool per page render; an action or route handler outside a render gets its own. */
const workersDb = cache(openWorkers);

/**
 * Work that goes on after a route has returned its Response (a streamed answer) has no request any more, so cookies()
 * throws there. The route reads the training flag while the request is alive and runs the stream inside `streamDb`:
 * getDb() then takes the flag from here, and the stream shares one pool.
 */
const scope = new AsyncLocalStorage<{ training: boolean; db?: Promise<Db> }>();
/** The training flag of the current request (call it in the route handler, before the stream starts). */
export async function requestTraining() {
  return isTrainingToken((await cookies()).get('fxl_session')?.value);
}
export function streamDb<T>(training: boolean, run: () => Promise<T>): Promise<T> {
  return scope.run({ training }, run);
}

export async function getDb(training?: boolean): Promise<Db> {
  if (onWorkers) {
    const s = scope.getStore();
    if (s && (training === undefined || training === s.training)) return (s.db ??= openWorkers(s.training));
    if (training === undefined) {
      const jar = await cookies();
      training = isTrainingToken(jar.get('fxl_session')?.value);
    }
    return workersDb(training);
  }
  g.__fxlDb ??= (process.env.DATABASE_URL ? openNeon(process.env.DATABASE_URL) : openLocal()).catch((e) => {
    g.__fxlDb = undefined; // retry on the next request
    throw e;
  });
  return g.__fxlDb;
}

export { schema };
