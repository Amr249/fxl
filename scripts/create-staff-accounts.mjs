// Creates the staff accounts FXL described, each with a username and a random password.
// Existing usernames are left untouched (their passwords are not reset). The new sign-in details are written
// to the file given as the first argument and are never printed.
// Usage: node --env-file=.env.production.local scripts/create-staff-accounts.mjs <output file>
import pg from 'pg';
import { randomInt } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const out = process.argv[2];
if (!out) throw new Error('Give the output file path');
const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) throw new Error('Set DATABASE_URL_UNPOOLED or DATABASE_URL');

const STAFF = [
  { name: 'مشعل', username: 'admin', role: 'admin', panel: 'الإدارة' },
  { name: 'مصافي', username: 'masafi', role: 'support', panel: 'المبيعات وخدمة العملاء' },
  { name: 'عمار', username: 'ammar', role: 'support', panel: 'المبيعات وخدمة العملاء' },
  { name: 'محمد أمين', username: 'mohammed.amin', role: 'ops', panel: 'العمليات والشحن' },
  { name: 'بخاري', username: 'bukhari', role: 'ops', panel: 'العمليات والشحن' },
  { name: 'عمار عبدالرحيم', username: 'ammar.abdulrahim', role: 'finance', panel: 'المحاسب' },
];

const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no look-alike characters
const newPassword = () => Array.from({ length: 12 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
const ITERATIONS = 100_000;
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, key, 256);
  return `pbkdf2$${ITERATIONS}$${Buffer.from(salt).toString('base64')}$${Buffer.from(bits).toString('base64')}`;
}

const db = new pg.Client({ connectionString: url });
await db.connect();
const lines = ['حسابات موظفي فليكس — https://portal.flexlogistics.pro', 'كل موظف يغيّر اسم المستخدم وكلمة المرور من «الإعدادات» بعد أول دخول.', ''];
let created = 0, skipped = 0;
try {
  for (const u of STAFF) {
    const password = newPassword();
    const r = await db.query(
      `insert into staff_users (name, username, password_hash, role, status) values ($1,$2,$3,$4,'active') on conflict (username) do nothing returning id`,
      [u.name, u.username, await hashPassword(password), u.role],
    );
    if (r.rowCount) { created++; lines.push(`${u.name} (${u.panel})`, `  اسم المستخدم: ${u.username}`, `  كلمة المرور: ${password}`, ''); }
    else skipped++;
  }
} finally {
  await db.end();
}
if (created) writeFileSync(out, lines.join('\n'), 'utf8');
console.log(`created ${created}, already existed ${skipped}`);
