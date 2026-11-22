import 'server-only';
import { getDb } from '@/db';
import { guessE164, toE164 } from '@/lib/phone';
import { err, ok, type Result } from '@/lib/result';
import type { ChannelName } from '@/modules/auth/channels';
import { checkOtp, issueOtp, otpTicket, type OtpCtx } from '@/modules/auth/otp';
import { parseIdentifier } from '@/modules/auth/service';
import { audit } from '@/modules/notify';
import { staffRepo } from './repo';
import type { Staff, StaffRole } from './session';

// ---------------------------------------------------------------- sign-in (same OTP rules as customers, purpose = staff)

/** Only active staff get a code; the answer is the same either way (never reveals whether the account exists). */
export async function requestStaffSignIn(identifierRaw: string, channel: ChannelName, ctx: OtpCtx) {
  const id = parseIdentifier(identifierRaw);
  if (!id) return err('badId', undefined, 'identifier');
  const u = await staffRepo.findByIdentifier(id);
  const destination = u && u.status === 'active' ? (channel === 'whatsapp' ? u.phone : u.email) : null;
  return issueOtp({ identifier: `staff:${id.email ?? id.phone}`, destination, channel, purpose: 'staff', staffId: u?.id ?? null, ctx });
}

export async function resendStaff(ticket: string, channel: ChannelName | undefined, ctx: OtpCtx) {
  const t = await otpTicket(ticket);
  if (!t || t.purpose !== 'staff') return err('noTicket');
  const ch = (channel ?? t.channel) as ChannelName;
  let destination = t.destination;
  if (ch !== t.channel) {
    const u = t.staffId ? await staffRepo.byId(t.staffId) : null;
    destination = u && u.status === 'active' ? (ch === 'whatsapp' ? u.phone : u.email) : null;
  }
  return issueOtp({ identifier: t.identifier, destination, channel: ch, purpose: 'staff', staffId: t.staffId, ctx });
}

export async function verifyStaff(ticket: string, code: string): Promise<Result<{ staffId: string }>> {
  const r = await checkOtp(ticket, code, ['staff']);
  if (!r.ok) return r;
  const u = r.value.staffId ? await staffRepo.byId(r.value.staffId) : null;
  if (!u || u.status !== 'active') return err('expired');
  return ok({ staffId: u.id });
}

export async function staffTicketInfo(ticket: string) {
  const t = await otpTicket(ticket);
  if (!t || t.purpose !== 'staff') return null;
  return { channel: t.channel as ChannelName, destination: t.destination, createdAt: t.createdAt };
}

// ---------------------------------------------------------------- team (admin only; checked in the actions)

export const normalisePhone = (raw: string) => guessE164(raw) ?? toE164('SA', raw);

export async function addStaff(actor: Staff, v: { name: string; email: string; phone: string | null; role: StaffRole }): Promise<Result<{ id: string }>> {
  const phone = v.phone ? normalisePhone(v.phone) : null;
  if (v.phone && !phone) return err('phone', undefined, 'phone');
  const taken = await staffRepo.emailOrPhoneTaken(v.email, phone);
  if (taken.length) return err(taken[0] === 'email' ? 'emailTaken' : 'phoneTaken', undefined, taken[0]);
  const db = await getDb();
  const u = await db.transaction(async (tx) => {
    const row = await staffRepo.insert(tx, { name: v.name, email: v.email, phone, role: v.role });
    await audit(tx, { actorType: 'staff', actorId: actor.id, action: 'staff.add', entity: 'staff', entityId: row.id, diff: { name: v.name, email: v.email, phone, role: v.role } });
    return row;
  });
  return ok({ id: u.id });
}

export async function setStaffRole(actor: Staff, id: string, role: StaffRole): Promise<Result<null>> {
  if (id === actor.id) return err('self');
  const u = await staffRepo.byId(id);
  if (!u) return err('notFound');
  if (u.role === role) return ok(null);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await staffRepo.update(tx, id, { role });
    await audit(tx, { actorType: 'staff', actorId: actor.id, action: 'staff.role', entity: 'staff', entityId: id, diff: { from: u.role, to: role } });
  });
  return ok(null);
}

export async function setStaffStatus(actor: Staff, id: string, status: 'active' | 'disabled'): Promise<Result<null>> {
  if (id === actor.id) return err('self');
  const u = await staffRepo.byId(id);
  if (!u) return err('notFound');
  if (u.status === status) return ok(null);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await staffRepo.update(tx, id, { status });
    if (status === 'disabled') await staffRepo.revokeSessions(tx, id); // signed out everywhere at once
    await audit(tx, { actorType: 'staff', actorId: actor.id, action: status === 'disabled' ? 'staff.disable' : 'staff.enable', entity: 'staff', entityId: id, diff: { from: u.status, to: status } });
  });
  return ok(null);
}
