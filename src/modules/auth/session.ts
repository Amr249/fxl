import 'server-only';
import { trainingToken } from '@/db/training';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { newToken, sha256 } from '@/lib/crypto';
import { authRepo } from './repo';

export const SESSION_COOKIE = 'fxl_session';
export const TICKET_COOKIE = 'fxl_otp';
const DAYS = 30;

const cookieBase = { httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/' };

export async function startSession(customerId: string, ctx: { ip: string; userAgent: string | null }, training?: boolean) {
  const token = training ? trainingToken(newToken()) : newToken();
  const expiresAt = new Date(Date.now() + DAYS * 86_400_000);
  await authRepo.insertSession({ customerId, tokenHash: sha256(token), expiresAt, ip: ctx.ip, userAgent: ctx.userAgent }, training);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, { ...cookieBase, maxAge: DAYS * 86_400 });
  jar.delete(TICKET_COOKIE);
}

/** The signed-in customer for this request (null when signed out). Cached per request. */
export const currentCustomer = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const r = await authRepo.sessionWithCustomer(sha256(token));
  if (!r || r.customer.status !== 'active') return null;
  // sliding expiry: renew in the database at most once an hour
  if (Date.now() - r.session.lastSeenAt.getTime() > 3_600_000) await authRepo.touchSession(r.session.id, new Date(Date.now() + DAYS * 86_400_000));
  return r.customer;
});

export async function requireCustomer(locale: string) {
  const c = await currentCustomer();
  if (!c) redirect(`/api/auth/expired?locale=${locale}`);
  return c;
}

export async function endSession(all = false) {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    if (all) {
      const r = await authRepo.sessionWithCustomer(sha256(token));
      if (r) await authRepo.revokeAllSessions(r.customer.id);
    } else await authRepo.revokeSession(sha256(token));
  }
  jar.delete(SESSION_COOKIE);
}

/** Hash of this browser's session token (to mark "this device" in the sessions list). */
export async function currentSessionHash() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? sha256(token) : null;
}

export async function setTicket(id: string) {
  (await cookies()).set(TICKET_COOKIE, id, { ...cookieBase, maxAge: 15 * 60 });
}
export async function getTicket() {
  return (await cookies()).get(TICKET_COOKIE)?.value ?? null;
}
