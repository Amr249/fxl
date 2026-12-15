// STAGING only: gives the five demo staff users (admin, ops, finance, sales, sales2) one new random password
// and disables every other staff account copied from production.
// The password is written to the file given as the first argument and never printed.
// Usage: node --env-file=.env.staging.local scripts/staging-accounts.mjs <output file>
import pg from 'pg';
import { randomInt } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const out = process.argv[2];
const url = process.env.DATABASE_URL_UNPOOLED;
if (!out || !url) throw new Error('Give the output file and run with .env.staging.local');

const A = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const password = Array.from({ length: 14 }, () => A[randomInt(A.length)]).join('');
const N = 100_000;
const salt = crypto.getRandomValues(new Uint8Array(16));
const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: N }, key, 256);
const hash = `pbkdf2$${N}$${Buffer.from(salt).toString('base64')}$${Buffer.from(bits).toString('base64')}`;

const DEMO = [
  ['admin', 'سارة الحربي', 'admin', false],
  ['ops', 'خالد الزهراني', 'ops', false],
  ['finance', 'نورة القحطاني', 'finance', false],
  ['sales', 'فيصل الشمري', 'support', true],
  ['sales2', 'ريم العتيبي', 'support', false],
];

const db = new pg.Client({ connectionString: url });
await db.connect();
for (const [u, , role, lead] of DEMO) {
  const r = await db.query(`update staff_users set password_hash = $2, role = $3, team_lead = $4, status = 'active' where username = $1`, [u, hash, role, lead]);
  if (!r.rowCount) await db.query(`insert into staff_users (name, username, password_hash, role, team_lead, status) values ($1,$2,$3,$4,$5,'active')`, [DEMO.find((d) => d[0] === u)[1], u, hash, role, lead]);
}
const off = await db.query(`update staff_users set status = 'disabled' where username is null or username <> all($1)`, [DEMO.map((d) => d[0])]);
const rows = await db.query('select username, role, team_lead, status from staff_users order by status, username');
const cust = await db.query('select count(*)::int n from customers');
await db.end();

writeFileSync(out, [
  'حسابات البيئة التجريبية — https://staging.flexlogistics.pro/ar/staff/sign-in',
  'بيانات وهمية فقط. كلمة المرور واحدة لكل الحسابات:',
  `  ${password}`,
  '',
  'admin (الإدارة) · ops (العمليات) · finance (المحاسب) · sales (مدير المبيعات) · sales2 (مبيعات)',
  '',
].join('\n'), 'utf8');
console.log(JSON.stringify(rows.rows), 'disabled', off.rowCount, 'customers', cust.rows[0].n);
