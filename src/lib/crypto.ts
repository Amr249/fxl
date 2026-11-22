import 'server-only';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

function secret() {
  const s = process.env.AUTH_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === 'production') throw new Error('AUTH_SECRET must be set (32+ characters)');
  return 'dev-only-secret-change-me-dev-only-secret';
}

/** 6-digit code, uniformly random. */
export const newOtp = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

/** Codes are only stored as a keyed hash, bound to their ticket so a hash can't be reused elsewhere. */
export const hashOtp = (ticketSalt: string, code: string) => createHmac('sha256', secret()).update(`${ticketSalt}:${code}`).digest('hex');

export function sameHash(a: string, b: string) {
  const x = Buffer.from(a, 'hex'), y = Buffer.from(b, 'hex');
  return x.length === y.length && timingSafeEqual(x, y);
}

export const newToken = () => randomBytes(32).toString('base64url');
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const randomDigits = (n: number) => Array.from({ length: n }, () => randomInt(0, 10)).join('');
