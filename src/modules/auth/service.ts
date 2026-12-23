import 'server-only';
import { z } from 'zod';
import { ringStaff } from '@/modules/notify/staff-bell';
import { trainingLogin } from '@/db/training';
import { getDb } from '@/db';
import { randomDigits } from '@/lib/crypto';
import { checkPhone, emailDomainExists } from '@/lib/contact-check';
import { hashPassword, verifyPassword } from '@/lib/password';
import { guessE164 } from '@/lib/phone';
import { err, ok, type Result } from '@/lib/result';
import type { ChannelName } from './channels';
import { checkOtp, issueOtp, OTP_RULES, type OtpCtx } from './otp';
import { authRepo } from './repo';
import type { SignUpInput } from './schema';

export { OTP_RULES };

type Ctx = OtpCtx;
// only the password's hash is kept with the code, never the password itself
type SignUpPayload = Omit<SignUpInput, 'companyName' | 'password'> & { companyName: string | null; passwordHash: string };

/** Normalises what the customer typed in the sign-in field. */
export function parseIdentifier(raw: string): { email?: string; phone?: string } | null {
  const v = raw.trim();
  if (v.includes('@')) {
    const e = z.string().email().safeParse(v.toLowerCase());
    return e.success ? { email: e.data } : null;
  }
  const p = guessE164(v);
  return p ? { phone: p } : null;
}

const issue = (o: {
  identifier: string; destination: string | null; channel: ChannelName; purpose: 'signup' | 'login' | 'reset';
  customerId?: string | null; payload?: SignUpPayload | null; ctx: Ctx;
}) => issueOtp(o);

const MAX_FAILS = 5;
const LOCK_MINUTES = 15;

/**
 * Mobile number or email + password. One answer for an unknown account, a wrong password and a blocked account.
 * An account with no password yet (older accounts, customers staff added) gets 'noPassword': it sets one with a code.
 */
export async function signInPassword(identifierRaw: string, password: string): Promise<Result<{ customerId: string; training: boolean }>> {
  const id = parseIdentifier(identifierRaw);
  if (!id) return err('badId', undefined, 'identifier');
  const training = id.email === trainingLogin && typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';
  const c = await authRepo.findCustomerByIdentifier(id, training);
  if (c?.lockedUntil && c.lockedUntil > new Date()) {
    await verifyPassword(password, null);
    return err('locked', { n: String(Math.max(1, Math.ceil((c.lockedUntil.getTime() - Date.now()) / 60_000))) }, 'password');
  }
  const good = await verifyPassword(password, c?.status === 'active' ? c.passwordHash : null);
  if (c && c.status === 'active' && !c.passwordHash) return err('noPassword', undefined, 'password');
  if (!c) return err('badLogin', undefined, 'password');
  if (!good) {
    const fails = c.failedLogins + 1;
    const lock = fails >= MAX_FAILS;
    await authRepo.loginResult(c.id, { failedLogins: lock ? 0 : fails, lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null }, training);
    return err(lock ? 'locked' : 'badLogin', lock ? { n: String(LOCK_MINUTES) } : undefined, 'password');
  }
  if (c.failedLogins || c.lockedUntil) await authRepo.loginResult(c.id, { failedLogins: 0, lockedUntil: null }, training);
  return ok({ customerId: c.id, training });
}

/** A code to set a new password: forgotten password, or an account that has none yet. */
export async function requestReset(identifierRaw: string, channel: ChannelName, ctx: Ctx) {
  const id = parseIdentifier(identifierRaw);
  if (!id) return err('badId', undefined, 'identifier');
  const c = await authRepo.findCustomerByIdentifier(id);
  const ch: ChannelName = c && channel === 'email' && !c.email ? 'whatsapp' : channel; // a customer staff added from WhatsApp may have no email
  const destination = c && c.status === 'active' ? (ch === 'whatsapp' ? c.phone : c.email) : null;
  return issue({ identifier: (id.email ?? id.phone)!, destination, channel: ch, purpose: 'reset', customerId: c?.id, ctx });
}

export async function requestSignUp(input: SignUpInput, ctx: Ctx) {
  const phone = checkPhone(input.country, input.phone);
  if (!phone) return err('phone', undefined, 'phone');
  if (!(await emailDomainExists(input.email))) return err('emailDomain', undefined, 'email');
  if (await authRepo.findCustomerByIdentifier({ email: input.email, phone })) return err('exists');
  const { password, ...rest } = input;
  const payload: SignUpPayload = { ...rest, phone, companyName: input.companyName || null, passwordHash: await hashPassword(password) };
  const destination = input.channel === 'whatsapp' ? phone : input.email;
  return issue({ identifier: destination, destination, channel: input.channel, purpose: 'signup', payload, ctx });
}

/** New code for the same ticket, optionally on the other channel. */
export async function resend(ticket: string, channel: ChannelName | undefined, ctx: Ctx) {
  const t = await authRepo.otpById(ticket);
  if (!t || !['signup', 'login', 'reset'].includes(t.purpose)) return err('noTicket');
  const ch = (channel ?? t.channel) as ChannelName;
  let destination = t.destination;
  let identifier = t.identifier;
  if (ch !== t.channel) {
    if (t.purpose === 'signup') {
      const p = t.payload as SignUpPayload;
      destination = identifier = ch === 'whatsapp' ? p.phone : p.email;
    } else if (t.customerId) {
      const c = await authRepo.customerById(t.customerId);
      if (c && ch === 'email' && !c.email) return err('send');
      destination = c ? (ch === 'whatsapp' ? c.phone : c.email) : null;
    }
  }
  return issue({ identifier, destination, channel: ch, purpose: t.purpose as 'signup' | 'login' | 'reset', customerId: t.customerId, payload: t.payload as SignUpPayload | null, ctx });
}

async function newAccountCode() {
  for (let i = 0; i < 20; i++) {
    const code = `FXL-${randomDigits(i < 10 ? 4 : 6)}`;
    if (!(await authRepo.accountCodeExists(code))) return code;
  }
  throw new Error('could not allocate an account code');
}

/** Checks the code. A reset code also needs the new password. */
export async function verify(ticket: string, code: string, newPassword?: string): Promise<Result<{ customerId: string }>> {
  const pending = await authRepo.otpById(ticket);
  if (pending?.purpose === 'reset' && !newPassword) return err('passwordShort', undefined, 'password');
  const r = await checkOtp(ticket, code, ['signup', 'login', 'reset']);
  if (!r.ok) return r;
  const t = r.value;
  const now = new Date();
  if (t.purpose === 'signup') {
    const p = t.payload as SignUpPayload;
    if (await authRepo.findCustomerByIdentifier({ email: p.email, phone: p.phone })) return err('exists');
    const c = await authRepo.insertCustomer({
      accountCode: await newAccountCode(), fullName: p.fullName, email: p.email, phone: p.phone, country: p.country,
      companyName: p.companyName, otpChannel: t.channel, passwordHash: p.passwordHash ?? null,
      emailVerifiedAt: t.channel === 'email' ? now : null, phoneVerifiedAt: t.channel === 'whatsapp' ? now : null,
    });
    await ringStaff(await getDb(), 'customer.new', { customerId: c.id }).catch((e) => console.error('[bell]', e)); // never stops a sign-up
    return ok({ customerId: c.id });
  }
  // the code reached this channel, so it is now verified
  if (!t.customerId) return err('noTicket');
  await authRepo.markVerified(t.customerId!, t.channel as ChannelName);
  if (t.purpose === 'reset' && newPassword) await authRepo.setPassword(t.customerId, await hashPassword(newPassword));
  return ok({ customerId: t.customerId! });
}

export async function ticketInfo(ticket: string) {
  const t = await authRepo.otpById(ticket);
  if (!t) return null;
  return { channel: t.channel as ChannelName, purpose: t.purpose, destination: t.destination, identifier: t.identifier, createdAt: t.createdAt };
}
