import 'server-only';
import { cache } from 'react';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDb, schema as s } from '@/db';
import { newToken, sha256 } from '@/lib/crypto';

// FXL staff sessions: separate cookie and table from customers, shorter life (12 hours, sliding).
export const STAFF_COOKIE = 'fxl_staff';
export const STAFF_TICKET_COOKIE = 'fxl_staff_otp';
const HOURS = 12;
const cookieBase = { httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/' };

export type StaffRole = 'admin' | 'ops' | 'finance' | 'support';
export type Staff = typeof s.staffUsers.$inferSelect;

export async function startStaffSession(staffId: string, ctx: { ip: string; userAgent: string | null }) {
  const db = await getDb();
  const token = newToken();
  await db.insert(s.staffSessions).values({ staffId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + HOURS * 3_600_000), ip: ctx.ip, userAgent: ctx.userAgent });
  const jar = await cookies();
  jar.set(STAFF_COOKIE, token, { ...cookieBase, maxAge: HOURS * 3600 });
  jar.delete(STAFF_TICKET_COOKIE);
}

/** The signed-in staff user for this request, or null. */
export const currentStaff = cache(async (): Promise<Staff | null> => {
  const token = (await cookies()).get(STAFF_COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const [r] = await db.select({ session: s.staffSessions, staff: s.staffUsers }).from(s.staffSessions)
    .innerJoin(s.staffUsers, eq(s.staffUsers.id, s.staffSessions.staffId))
    .where(and(eq(s.staffSessions.tokenHash, sha256(token)), isNull(s.staffSessions.revokedAt), gt(s.staffSessions.expiresAt, new Date())))
    .limit(1);
  if (!r || r.staff.status !== 'active') return null;
  if (Date.now() - r.session.lastSeenAt.getTime() > 15 * 60_000)
    await db.update(s.staffSessions).set({ lastSeenAt: new Date(), expiresAt: new Date(Date.now() + HOURS * 3_600_000) }).where(eq(s.staffSessions.id, r.session.id));
  return r.staff;
});

/** Use at the top of every staff page and action. Admin passes every role check. */
export async function requireStaff(locale: string, roles?: StaffRole[]): Promise<Staff> {
  const st = await currentStaff();
  if (!st) redirect(`/api/auth/expired?as=staff&locale=${locale}`);
  if (roles && st.role !== 'admin' && !roles.includes(st.role as StaffRole)) redirect(`/${locale}/staff`);
  return st;
}

export async function endStaffSession() {
  const jar = await cookies();
  const token = jar.get(STAFF_COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await db.update(s.staffSessions).set({ revokedAt: new Date() }).where(eq(s.staffSessions.tokenHash, sha256(token)));
  }
  jar.delete(STAFF_COOKIE);
}

export const STAFF_ROLES: StaffRole[] = ['admin', 'ops', 'finance', 'support'];

/** OTP ticket for the staff sign-in (separate cookie from the customer one). */
export async function setStaffTicket(id: string) {
  (await cookies()).set(STAFF_TICKET_COOKIE, id, { ...cookieBase, maxAge: 15 * 60 });
}
export async function getStaffTicket() {
  return (await cookies()).get(STAFF_TICKET_COOKIE)?.value ?? null;
}
