import 'server-only';

// Staff passwords: PBKDF2-SHA256 through WebCrypto (runs the same on Workers and Node). Stored as pbkdf2$iterations$salt$hash.
const ITERATIONS = 100_000;
const b64 = (b: ArrayBuffer | Uint8Array) => Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString('base64');

async function derive(password: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256));
}

export async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITERATIONS}$${b64(salt)}$${b64(await derive(password, salt, ITERATIONS))}`;
}

// Checked when the account does not exist or has no password, so the answer takes the same time either way.
const DUMMY = `pbkdf2$${ITERATIONS}$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=`;

export async function verifyPassword(password: string, stored: string | null | undefined) {
  const [kind, iter, saltB64, hashB64] = (stored || DUMMY).split('$');
  if (kind !== 'pbkdf2') return false;
  const want = Buffer.from(hashB64, 'base64');
  const got = await derive(password, new Uint8Array(Buffer.from(saltB64, 'base64')), Number(iter) || ITERATIONS);
  let diff = want.length ^ got.length;
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ (want[i] ?? 0);
  return diff === 0 && !!stored;
}
