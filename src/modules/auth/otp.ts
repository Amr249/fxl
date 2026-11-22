import 'server-only';
import { randomUUID } from 'node:crypto';
import { hashOtp, newOtp, sameHash } from '@/lib/crypto';
import { err, ok, type Result } from '@/lib/result';
import { getChannel, isDevChannel, shownDevCode, type ChannelName } from './channels';
import { authRepo } from './repo';

// One-time codes shared by every flow: customer sign-up / sign-in, staff sign-in, and verifying a contact in the account page.
// Rules: 6 digits, 5 minutes, 5 tries, 60 s between sends, 5 per identifier and 30 per IP each hour, only the hash is stored.
export const OTP_RULES = { ttlMs: 5 * 60_000, maxAttempts: 5, resendAfterS: 60, perIdentifierHour: 5, perIpHour: 30 };

export type OtpPurpose = 'signup' | 'login' | 'staff' | 'verify';
export type OtpCtx = { ip: string; locale: 'ar' | 'en' };
export type OtpRow = NonNullable<Awaited<ReturnType<typeof authRepo.otpById>>>;

/**
 * Rate-limits, stores the hashed code and sends it. `destination` null = unknown account:
 * nothing is sent but the answer looks the same (no account enumeration).
 */
export async function issueOtp(o: {
  identifier: string; destination: string | null; channel: ChannelName; purpose: OtpPurpose;
  customerId?: string | null; staffId?: string | null; payload?: unknown; ctx: OtpCtx;
}): Promise<Result<{ ticket: string }>> {
  const hourAgo = new Date(Date.now() - 3_600_000);
  const recent = await authRepo.recentOtps(o.identifier, hourAgo);
  if (recent.length) {
    const s = Math.ceil(OTP_RULES.resendAfterS - (Date.now() - recent[0].createdAt.getTime()) / 1000);
    if (s > 0) return err('wait', { s });
  }
  if (recent.length >= OTP_RULES.perIdentifierHour) return err('rate');
  if ((await authRepo.otpCountByIp(o.ctx.ip, hourAgo)) >= OTP_RULES.perIpHour) return err('rate');

  const id = randomUUID();
  const code = process.env.DEMO_OTP_CODE && isDevChannel(o.channel) ? process.env.DEMO_OTP_CODE : newOtp();
  await authRepo.insertOtp({
    id, identifier: o.identifier, destination: o.destination, channel: o.channel, purpose: o.purpose,
    customerId: o.customerId ?? null, staffId: o.staffId ?? null, codeHash: hashOtp(id, code), payload: o.payload ?? null,
    expiresAt: new Date(Date.now() + OTP_RULES.ttlMs), ip: o.ctx.ip,
  });
  if (o.destination && !(await getChannel(o.channel).send(o.destination, code, o.ctx.locale))) return err('send');
  return ok({ ticket: id });
}

/** Checks a code against its ticket (expiry, tries, hash) and consumes it. Only tickets of the given purposes are accepted. */
export async function checkOtp(ticket: string, code: string, purposes: OtpPurpose[]): Promise<Result<OtpRow>> {
  const t = await authRepo.otpById(ticket);
  if (!t || !purposes.includes(t.purpose as OtpPurpose)) return err('noTicket');
  if (t.consumedAt || t.expiresAt < new Date()) return err('expired');
  if (t.attempts >= OTP_RULES.maxAttempts) return err('tooMany');
  if (!t.destination || !sameHash(t.codeHash, hashOtp(t.id, code))) {
    const used = await authRepo.bumpAttempts(t.id);
    const left = OTP_RULES.maxAttempts - used;
    return left > 0 ? err('invalid', { n: left }) : err('tooMany');
  }
  if (!(await authRepo.consumeOtp(t.id))) return err('expired');
  return ok(t);
}

/** Development only: the last code sent to this destination, to show on screen. */
export function devCodeFor(channel: ChannelName, destination: string | null) {
  return destination && isDevChannel(channel) ? shownDevCode(destination) : undefined;
}

export async function otpTicket(ticket: string) {
  return authRepo.otpById(ticket);
}
