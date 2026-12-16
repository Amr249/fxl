import 'server-only';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { headers } from 'next/headers';
import { getDb, schema as s } from '@/db';
import { newToken, sha256 } from '@/lib/crypto';
import { emailButton, emailShell, esc } from '@/lib/email-layout';
import { hashPassword } from '@/lib/password';
import { err, ok, type Result } from '@/lib/result';
import { parseIdentifier } from './service';
import { authRepo } from './repo';

// Password reset by an emailed link, for customers and staff.
// The link is valid for 30 minutes and works once; only the token's hash is stored.
// After the new password is saved, every signed-in device of that account is signed out.
// The answer is the same whether or not the account exists, so the form cannot be used to find accounts.

export type ResetKind = 'customer' | 'staff';
export const RESET_TTL_MIN = 30;
const PER_ACCOUNT_HOUR = 3;
const PER_IP_HOUR = 20;

async function origin() {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'client.flexlogistics.pro';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') || host.startsWith('127.') ? 'http' : 'https');
  return `${proto}://${host}`;
}

async function findAccount(kind: ResetKind, raw: string): Promise<{ id: string; email: string; name: string } | null> {
  if (kind === 'customer') {
    const id = parseIdentifier(raw);
    if (!id) return null;
    const c = await authRepo.findCustomerByIdentifier(id);
    return c && c.status === 'active' && c.email ? { id: c.id, email: c.email, name: c.fullName } : null;
  }
  const login = raw.trim().toLowerCase();
  if (!login) return null;
  const db = await getDb();
  const [u] = await db.select().from(s.staffUsers)
    .where(sql`${s.staffUsers.username} = ${login} or ${s.staffUsers.email} = ${login}`).limit(1);
  return u && u.status === 'active' && u.email ? { id: u.id, email: u.email, name: u.name } : null;
}

const TXT = {
  customer: { label: 'بوابة العملاء', path: 'reset-password' },
  staff: { label: 'دخول الموظفين', path: 'staff/reset-password' },
};

async function sendLink(to: string, name: string, url: string) {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    if (process.env.NODE_ENV === 'production') return false;
    console.log(`\n[reset:dev] ${to}: ${url}\n`);
    return true;
  }
  const html = emailShell({
    label: 'إعادة تعيين كلمة المرور',
    title: 'تعيين كلمة مرور جديدة',
    preheader: `رابط تعيين كلمة مرور جديدة، صالح لمدة ${RESET_TTL_MIN} دقيقة.`,
    intro: `مرحباً ${esc(name)}، وصلنا طلب لتعيين كلمة مرور جديدة لحسابك في فليكس. اضغط الزر لاختيار كلمة المرور الجديدة.`,
    main: emailButton('تعيين كلمة مرور جديدة', url),
    note: `الرابط صالح لمدة ${RESET_TTL_MIN} دقيقة ولمرة واحدة فقط. بعد التغيير يُسجَّل خروجك من كل الأجهزة.<br>إذا لم تطلب هذا فتجاهل الرسالة، وتبقى كلمة مرورك كما هي.`,
  });
  const text = `مرحباً ${name}،\nلتعيين كلمة مرور جديدة لحسابك في فليكس افتح الرابط التالي:\n${url}\nالرابط صالح لمدة ${RESET_TTL_MIN} دقيقة ولمرة واحدة فقط. إذا لم تطلب هذا فتجاهل الرسالة.`;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM ?? 'FXL <no-reply@fxl.example>', to: [to], subject: 'تعيين كلمة مرور جديدة لحسابك في فليكس', html, text }),
  });
  if (!res.ok) console.error('[reset] email send failed', res.status, await res.text().catch(() => ''));
  return res.ok;
}

/** Emails a reset link when the account exists, is active and has an email. Same answer either way. */
export async function requestResetLink(kind: ResetKind, identifier: string, ctx: { ip: string; locale: string }): Promise<Result<null>> {
  const db = await getDb();
  const hourAgo = new Date(Date.now() - 3_600_000);
  const [byIp] = await db.select({ n: sql<number>`count(*)::int` }).from(s.passwordResets)
    .where(and(eq(s.passwordResets.ip, ctx.ip), gt(s.passwordResets.createdAt, hourAgo)));
  if ((byIp?.n ?? 0) >= PER_IP_HOUR) return err('rate');
  const acc = await findAccount(kind, identifier);
  if (!acc) return ok(null);
  const [byAcc] = await db.select({ n: sql<number>`count(*)::int` }).from(s.passwordResets)
    .where(and(eq(s.passwordResets.kind, kind), eq(s.passwordResets.accountId, acc.id), gt(s.passwordResets.createdAt, hourAgo)));
  if ((byAcc?.n ?? 0) >= PER_ACCOUNT_HOUR) return ok(null); // quietly: the earlier links still work
  const token = newToken();
  // a new link replaces any earlier unused one
  await db.update(s.passwordResets).set({ usedAt: new Date() })
    .where(and(eq(s.passwordResets.kind, kind), eq(s.passwordResets.accountId, acc.id), isNull(s.passwordResets.usedAt)));
  await db.insert(s.passwordResets).values({ kind, accountId: acc.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + RESET_TTL_MIN * 60_000), ip: ctx.ip });
  const url = `${await origin()}/${ctx.locale}/${TXT[kind].path}?t=${encodeURIComponent(token)}`;
  if (!(await sendLink(acc.email, acc.name, url))) return err('send');
  return ok(null);
}

/** Is the link still good? (shown before asking for the new password) */
export async function resetLinkValid(kind: ResetKind, token: string) {
  if (!token || token.length > 100) return false;
  const db = await getDb();
  const [r] = await db.select({ id: s.passwordResets.id }).from(s.passwordResets)
    .where(and(eq(s.passwordResets.tokenHash, sha256(token)), eq(s.passwordResets.kind, kind), isNull(s.passwordResets.usedAt), gt(s.passwordResets.expiresAt, new Date())))
    .limit(1);
  return !!r;
}

/** Uses the link once: saves the new password and signs the account out everywhere. */
export async function resetWithLink(kind: ResetKind, token: string, password: string): Promise<Result<null>> {
  if (!token || token.length > 100) return err('linkBad');
  const passwordHash = await hashPassword(password);
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [r] = await tx.update(s.passwordResets).set({ usedAt: new Date() })
      .where(and(eq(s.passwordResets.tokenHash, sha256(token)), eq(s.passwordResets.kind, kind), isNull(s.passwordResets.usedAt), gt(s.passwordResets.expiresAt, new Date())))
      .returning({ accountId: s.passwordResets.accountId });
    if (!r) return err('linkBad');
    const now = new Date();
    if (kind === 'customer') {
      await tx.update(s.customers).set({ passwordHash, failedLogins: 0, lockedUntil: null, emailVerifiedAt: sql`coalesce(${s.customers.emailVerifiedAt}, now())` }).where(eq(s.customers.id, r.accountId));
      await tx.update(s.sessions).set({ revokedAt: now }).where(and(eq(s.sessions.customerId, r.accountId), isNull(s.sessions.revokedAt)));
    } else {
      await tx.update(s.staffUsers).set({ passwordHash, failedLogins: 0, lockedUntil: null }).where(eq(s.staffUsers.id, r.accountId));
      await tx.update(s.staffSessions).set({ revokedAt: now }).where(and(eq(s.staffSessions.staffId, r.accountId), isNull(s.staffSessions.revokedAt)));
    }
    return ok(null);
  });
}
