// Loads the reference data (cities and ports) into the database named by DATABASE_URL_UNPOOLED / DATABASE_URL.
// Only cities and ports that are not there yet are added (matched by country + English name), so it is safe to run again. Usage: npm run db:seed
import pg from 'pg';
import { CITIES, PORTS } from '../src/db/seed-data.ts';

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) throw new Error('Set DATABASE_URL_UNPOOLED or DATABASE_URL');
const db = new pg.Client({ connectionString: url });
await db.connect();
try {
  const have = new Set((await db.query('select country, name_en from cities')).rows.map((r) => `${r.country}|${r.name_en}`));
  const havePorts = new Set((await db.query('select country, name_en from ports')).rows.map((r) => `${r.country}|${r.name_en}`));
  let cities = 0, ports = 0;
  for (const [country, region, ar, en] of CITIES) {
    if (have.has(`${country}|${en}`)) continue;
    await db.query('insert into cities (country, region, name_ar, name_en) values ($1,$2,$3,$4)', [country, region, ar, en]);
    cities++;
  }
  for (const [country, kind, ar, en, code] of PORTS) {
    if (havePorts.has(`${country}|${en}`)) continue;
    await db.query('insert into ports (country, kind, name_ar, name_en, code) values ($1,$2,$3,$4,$5)', [country, kind, ar, en, code]);
    ports++;
  }
  console.log(`seeded ${cities} cities and ${ports} ports`);
} finally {
  await db.end();
}
