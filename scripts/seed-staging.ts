// Fills the STAGING database (Neon branch "staging") with the same demo data the local dev database gets.
// Usage: npx tsx --conditions=react-server --env-file=.env.staging.local scripts/seed-staging.ts
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from '../src/db/schema';
import { seedDemo } from '../src/db/demo-seed';

const url = process.env.DATABASE_URL_UNPOOLED;
if (!url || !/staging/.test(process.env.STAGING_GUARD ?? '')) throw new Error('Run with .env.staging.local and STAGING_GUARD=staging');
const pool = new pg.Pool({ connectionString: url });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
await seedDemo(drizzle(pool, { schema }) as any);
await pool.end();
console.log('seeded');
