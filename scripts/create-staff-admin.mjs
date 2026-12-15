// Creates (or resets) a staff admin with a username and password in the database named by
// DATABASE_URL_UNPOOLED / DATABASE_URL. The password is typed hidden and never printed.
// Usage: node --env-file=.env.production.local scripts/create-staff-admin.mjs
import pg from 'pg';
import readline from 'node:readline';

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) throw new Error('Set DATABASE_URL_UNPOOLED or DATABASE_URL');

const ask = (q, hidden = false) => new Promise((resolve) => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) rl._writeToOutput = (s) => { if (s.includes(q)) process.stdout.write(q); };
  rl.question(q, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(a.trim()); });
});

const ITERATIONS = 100_000;
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, key, 256);
  return `pbkdf2$${ITERATIONS}$${Buffer.from(salt).toString('base64')}$${Buffer.from(bits).toString('base64')}`;
}

const name = await ask('Full name: ');
const email = (await ask('Work email: ')).toLowerCase();
const username = (await ask('Username (a-z, 0-9, . _ -): ')).toLowerCase();
const password = await ask('Password (8+ characters, hidden): ', true);
const again = await ask('Repeat password: ', true);
if (!name || !/^\S+@\S+\.\S+$/.test(email)) throw new Error('Name and a valid email are required');
if (!/^[a-z0-9._-]{3,32}$/.test(username)) throw new Error('Username must be 3-32 characters: a-z, 0-9, . _ -');
if (password.length < 8) throw new Error('Password must be at least 8 characters');
if (password !== again) throw new Error('The two passwords do not match');

const db = new pg.Client({ connectionString: url });
await db.connect();
try {
  const hash = await hashPassword(password);
  const r = await db.query(
    `insert into staff_users (name, email, username, password_hash, role, status) values ($1,$2,$3,$4,'admin','active')
     on conflict (email) do update set name = excluded.name, username = excluded.username, password_hash = excluded.password_hash,
       role = 'admin', status = 'active', failed_logins = 0, locked_until = null
     returning (xmax = 0) as created`,
    [name, email, username, hash],
  );
  console.log(r.rows[0].created ? `Admin "${username}" created.` : `Admin "${username}" updated.`);
} finally {
  await db.end();
}
