import 'server-only';
import { z } from 'zod';
import { randomDigits } from '@/lib/crypto';
import { guessE164, toE164 } from '@/lib/phone';
import { err, ok, type Result } from '@/lib/result';
import type { ChannelName } from './channels';
import { checkOtp, issueOtp, OTP_RULES, type OtpCtx } from './otp';
import { authRepo } from './repo';
import type { SignUpInput } from './schema';

export { OTP_RULES };

type Ctx = OtpCtx;
type SignUpPayload = Omit<SignUpInput, 'companyName'> & { companyName: string | null };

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
  identifier: string; destination: string | null; channel: ChannelName; purpose: 'signup' | 'login';
  customerId?: string | null; payload?: SignUpPayload | null; ctx: Ctx;
}) => issueOtp(o);

export async function requestSignIn(identifierRaw: string, channel: ChannelName, ctx: Ctx) {
  const id = parseIdentifier(identifierRaw);
  if (!id) return err('badId', undefined, 'identifier');
  const c = await authRepo.findCustomerByIdentifier(id);
  const destination = c && c.status === 'active' ? (channel === 'whatsapp' ? c.phone : c.email) : null;
  return issue({ identifier: (id.email ?? id.phone)!, destination, channel, purpose: 'login', customerId: c?.id, ctx });
}

export async function requestSignUp(input: SignUpInput, ctx: Ctx) {
  const phone = toE164(input.country, input.phone);
  if (!phone) return err('phone', undefined, 'phone');
  if (await authRepo.findCustomerByIdentifier({ email: input.email, phone })) return err('exists');
  const payload: SignUpPayload = { ...input, phone, companyName: input.companyName || null };
  const destination = input.channel === 'whatsapp' ? phone : input.email;
  return issue({ identifier: destination, destination, channel: input.channel, purpose: 'signup', payload, ctx });
}

/** New code for the same ticket, optionally on the other channel. */
export async function resend(ticket: string, channel: ChannelName | undefined, ctx: Ctx) {
  const t = await authRepo.otpById(ticket);
  if (!t || (t.purpose !== 'signup' && t.purpose !== 'login')) return err('noTicket');
  const ch = (channel ?? t.channel) as ChannelName;
  let destination = t.destination;
  let identifier = t.identifier;
  if (ch !== t.channel) {
    if (t.purpose === 'signup') {
      const p = t.payload as SignUpPayload;
      destination = identifier = ch === 'whatsapp' ? p.phone : p.email;
    } else if (t.customerId) {
      const c = await authRepo.customerById(t.customerId);
      destination = c ? (ch === 'whatsapp' ? c.phone : c.email) : null;
    }
  }
  return issue({ identifier, destination, channel: ch, purpose: t.purpose as 'signup' | 'login', customerId: t.customerId, payload: t.payload as SignUpPayload | null, ctx });
}

async function newAccountCode() {
  for (let i = 0; i < 20; i++) {
    const code = `FXL-${randomDigits(i < 10 ? 4 : 6)}`;
    if (!(await authRepo.accountCodeExists(code))) return code;
  }
  throw new Error('could not allocate an account code');
}

export async function verify(ticket: string, code: string): Promise<Result<{ customerId: string }>> {
  const r = await checkOtp(ticket, code, ['signup', 'login']);
  if (!r.ok) return r;
  const t = r.value;
  const now = new Date();
  if (t.purpose === 'signup') {
    const p = t.payload as SignUpPayload;
    if (await authRepo.findCustomerByIdentifier({ email: p.email, phone: p.phone })) return err('exists');
    const c = await authRepo.insertCustomer({
      accountCode: await newAccountCode(), fullName: p.fullName, email: p.email, phone: p.phone, country: p.country,
      companyName: p.companyName, otpChannel: t.channel,
      emailVerifiedAt: t.channel === 'email' ? now : null, phoneVerifiedAt: t.channel === 'whatsapp' ? now : null,
    });
    return ok({ customerId: c.id });
  }
  // the code reached this channel, so it is now verified
  if (!t.customerId) return err('noTicket');
  await authRepo.markVerified(t.customerId!, t.channel as ChannelName);
  return ok({ customerId: t.customerId! });
}

export async function ticketInfo(ticket: string) {
  const t = await authRepo.otpById(ticket);
  if (!t) return null;
  return { channel: t.channel as ChannelName, purpose: t.purpose, destination: t.destination, identifier: t.identifier, createdAt: t.createdAt };
}
