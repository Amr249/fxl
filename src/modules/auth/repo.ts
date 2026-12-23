import 'server-only';
import { and, count, desc, eq, gt, isNull, ne, or, sql } from 'drizzle-orm';
import { getDb, schema } from '@/db';

const { customers, otpCodes, sessions } = schema;

export const authRepo = {
  async findCustomerByIdentifier(id: { email?: string; phone?: string }, training?: boolean) {
    const db = await getDb(training);
    const conds = [id.email ? eq(customers.email, id.email) : undefined, id.phone ? eq(customers.phone, id.phone) : undefined].filter(Boolean);
    if (!conds.length) return null;
    const [c] = await db.select().from(customers).where(or(...conds)).limit(1);
    return c ?? null;
  },
  async accountCodeExists(code: string) {
    const db = await getDb();
    const [r] = await db.select({ n: count() }).from(customers).where(eq(customers.accountCode, code));
    return r.n > 0;
  },
  async insertCustomer(v: typeof customers.$inferInsert) {
    const db = await getDb();
    const [c] = await db.insert(customers).values(v).returning();
    return c;
  },
  async markVerified(id: string, channel: 'whatsapp' | 'email') {
    const db = await getDb();
    const col = channel === 'email' ? customers.emailVerifiedAt : customers.phoneVerifiedAt;
    await db.update(customers).set(channel === 'email' ? { emailVerifiedAt: new Date() } : { phoneVerifiedAt: new Date() })
      .where(and(eq(customers.id, id), isNull(col)));
  },
  async setPassword(id: string, passwordHash: string) {
    const db = await getDb();
    await db.update(customers).set({ passwordHash, failedLogins: 0, lockedUntil: null }).where(eq(customers.id, id));
  },
  async loginResult(id: string, v: { failedLogins: number; lockedUntil: Date | null }, training?: boolean) {
    const db = await getDb(training);
    await db.update(customers).set(v).where(eq(customers.id, id));
  },
  async customerById(id: string) {
    const db = await getDb();
    const [c] = await db.select().from(customers).where(eq(customers.id, id)).limit(1);
    return c ?? null;
  },

  // ---- OTP
  async insertOtp(v: typeof otpCodes.$inferInsert) {
    const db = await getDb();
    const [o] = await db.insert(otpCodes).values(v).returning();
    return o;
  },
  async setOtpHash(id: string, codeHash: string) {
    const db = await getDb();
    await db.update(otpCodes).set({ codeHash }).where(eq(otpCodes.id, id));
  },
  async otpById(id: string) {
    const db = await getDb();
    const [o] = await db.select().from(otpCodes).where(eq(otpCodes.id, id)).limit(1);
    return o ?? null;
  },
  async bumpAttempts(id: string) {
    const db = await getDb();
    const [o] = await db.update(otpCodes).set({ attempts: sql`${otpCodes.attempts} + 1` }).where(eq(otpCodes.id, id)).returning();
    return o.attempts;
  },
  async consumeOtp(id: string) {
    const db = await getDb();
    // only one request can consume a code
    const r = await db.update(otpCodes).set({ consumedAt: new Date() }).where(and(eq(otpCodes.id, id), isNull(otpCodes.consumedAt))).returning({ id: otpCodes.id });
    return r.length === 1;
  },
  /** Codes sent to this identifier / from this IP since `since`, newest first. */
  async recentOtps(identifier: string, since: Date) {
    const db = await getDb();
    return db.select({ createdAt: otpCodes.createdAt }).from(otpCodes)
      .where(and(eq(otpCodes.identifier, identifier), gt(otpCodes.createdAt, since))).orderBy(sql`${otpCodes.createdAt} desc`);
  },
  async otpCountByIp(ip: string, since: Date) {
    const db = await getDb();
    const [r] = await db.select({ n: count() }).from(otpCodes).where(and(eq(otpCodes.ip, ip), gt(otpCodes.createdAt, since)));
    return r.n;
  },

  // ---- sessions
  async insertSession(v: typeof sessions.$inferInsert, training?: boolean) {
    const db = await getDb(training);
    await db.insert(sessions).values(v);
  },
  async sessionWithCustomer(tokenHash: string) {
    const db = await getDb();
    const [r] = await db.select({ session: sessions, customer: customers }).from(sessions)
      .innerJoin(customers, eq(customers.id, sessions.customerId))
      .where(and(eq(sessions.tokenHash, tokenHash), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date()))).limit(1);
    return r ?? null;
  },
  async touchSession(id: string, expiresAt: Date) {
    const db = await getDb();
    await db.update(sessions).set({ lastSeenAt: new Date(), expiresAt }).where(eq(sessions.id, id));
  },
  async revokeSession(tokenHash: string) {
    const db = await getDb();
    await db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.tokenHash, tokenHash));
  },
  async revokeAllSessions(customerId: string) {
    const db = await getDb();
    await db.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.customerId, customerId), isNull(sessions.revokedAt)));
  },
  /** Active sessions of a customer, newest activity first (account page). */
  async activeSessions(customerId: string) {
    const db = await getDb();
    return db.select({ id: sessions.id, tokenHash: sessions.tokenHash, userAgent: sessions.userAgent, ip: sessions.ip, createdAt: sessions.createdAt, lastSeenAt: sessions.lastSeenAt })
      .from(sessions).where(and(eq(sessions.customerId, customerId), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date())))
      .orderBy(desc(sessions.lastSeenAt));
  },
  async revokeSessionById(customerId: string, id: string) {
    const db = await getDb();
    await db.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.id, id), eq(sessions.customerId, customerId), isNull(sessions.revokedAt)));
  },
  async revokeOtherSessions(customerId: string, keepTokenHash: string) {
    const db = await getDb();
    await db.update(sessions).set({ revokedAt: new Date() })
      .where(and(eq(sessions.customerId, customerId), isNull(sessions.revokedAt), ne(sessions.tokenHash, keepTokenHash)));
  },
};
