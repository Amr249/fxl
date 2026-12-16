import 'server-only';
import { getDb } from '@/db';
import { hashPassword, verifyPassword } from '@/lib/password';
import { guessE164, toE164 } from '@/lib/phone';
import { err, ok, type Result } from '@/lib/result';
import type { ChannelName } from '@/modules/auth/channels';
import { checkOtp, devCodeFor, issueOtp, otpTicket, type OtpCtx } from '@/modules/auth/otp';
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

// ---------------------------------------------------------------- sign-in with username and password

const MAX_FAILS = 5;
const LOCK_MINUTES = 15;

/** One answer for a wrong name, a wrong password, a disabled account and an account with no password. */
export async function signInStaffPassword(loginRaw: string, password: string): Promise<Result<{ staffId: string }>> {
  const login = loginRaw.trim().toLowerCase();
  const u = login ? await staffRepo.findByLogin(login) : null;
  if (u?.lockedUntil && u.lockedUntil > new Date()) {
    await verifyPassword(password, null);
    return err('locked', { n: String(Math.max(1, Math.ceil((u.lockedUntil.getTime() - Date.now()) / 60_000))) });
  }
  const good = await verifyPassword(password, u?.status === 'active' ? u.passwordHash : null);
  if (!u) return err('badLogin');
  if (!good) {
    const fails = u.failedLogins + 1;
    const lock = fails >= MAX_FAILS;
    await staffRepo.loginResult(u.id, { failedLogins: lock ? 0 : fails, lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null });
    return lock ? err('locked', { n: String(LOCK_MINUTES) }) : err('badLogin');
  }
  if (u.failedLogins || u.lockedUntil) await staffRepo.loginResult(u.id, { failedLogins: 0, lockedUntil: null });
  return ok({ staffId: u.id });
}

/** Everyone can change their own sign-in name. */
export async function setOwnUsername(actor: Staff, username: string): Promise<Result<null>> {
  if (await staffRepo.usernameTaken(username, actor.id)) return err('usernameTaken', undefined, 'username');
  const db = await getDb();
  await db.transaction(async (tx) => {
    await staffRepo.update(tx, actor.id, { username });
    await audit(tx, { actorType: 'staff', actorId: actor.id, action: 'staff.username', entity: 'staff', entityId: actor.id, diff: { from: actor.username, to: username } });
  });
  return ok(null);
}

/** Admin sets anyone's password; everyone can set their own. Other devices are signed out. */
export async function setStaffPassword(actor: Staff, id: string, password: string): Promise<Result<null>> {
  if (actor.role !== 'admin' && actor.id !== id) return err('notFound');
  const u = await staffRepo.byId(id);
  if (!u) return err('notFound');
  const passwordHash = await hashPassword(password);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await staffRepo.update(tx, id, { passwordHash, failedLogins: 0, lockedUntil: null });
    if (id !== actor.id) await staffRepo.revokeSessions(tx, id);
    await audit(tx, { actorType: 'staff', actorId: actor.id, action: 'staff.password', entity: 'staff', entityId: id, diff: {} });
  });
  return ok(null);
}

// ---------------------------------------------------------------- team (admin only; checked in the actions)

export const normalisePhone = (raw: string) => guessE164(raw) ?? toE164('SA', raw);

export async function addStaff(actor: Staff, v: { name: string; email: string | null; phone: string | null; role: StaffRole; username: string; password: string }): Promise<Result<{ id: string }>> {
  const phone = v.phone ? normalisePhone(v.phone) : null;
  if (v.phone && !phone) return err('phone', undefined, 'phone');
  const taken = await staffRepo.emailOrPhoneTaken(v.email, phone);
  if (taken.length) return err(taken[0] === 'email' ? 'emailTaken' : 'phoneTaken', undefined, taken[0]);
  if (await staffRepo.usernameTaken(v.username)) return err('usernameTaken', undefined, 'username');
  const passwordHash = await hashPassword(v.password);
  const db = await getDb();
  const u = await db.transaction(async (tx) => {
    const row = await staffRepo.insert(tx, { name: v.name, email: v.email, phone, role: v.role, username: v.username, passwordHash });
    await audit(tx, { actorType: 'staff', actorId: actor.id, action: 'staff.add', entity: 'staff', entityId: row.id, diff: { name: v.name, email: v.email, phone, role: v.role, username: v.username } });
    return row;
  });
  return ok({ id: u.id });
}

/** Name, work email, mobile and sign-in name of a staff member (admin only; checked in the action). */
export async function setStaffDetails(actor: Staff, id: string, v: { name: string; email: string | null; phone: string | null; username: string }): Promise<Result<null>> {
  const u = await staffRepo.byId(id);
  if (!u) return err('notFound');
  const phone = v.phone ? normalisePhone(v.phone) : null;
  if (v.phone && !phone) return err('phone', undefined, 'phone');
  const taken = await staffRepo.emailOrPhoneTaken(v.email, phone, id);
  if (taken.length) return err(taken[0] === 'email' ? 'emailTaken' : 'phoneTaken', undefined, taken[0]);
  if (await staffRepo.usernameTaken(v.username, id)) return err('usernameTaken', undefined, 'username');
  const db = await getDb();
  await db.transaction(async (tx) => {
    await staffRepo.update(tx, id, { name: v.name, email: v.email, phone, username: v.username });
    await audit(tx, { actorType: 'staff', actorId: actor.id, action: 'staff.details', entity: 'staff', entityId: id, diff: { from: { name: u.name, email: u.email, phone: u.phone, username: u.username }, to: { name: v.name, email: v.email, phone, username: v.username } } });
  });
  return ok(null);
}

export async function setStaffRole(actor: Staff, id: string, role: StaffRole): Promise<Result<null>> {
  if (id === actor.id) return err('self');
  const u = await staffRepo.byId(id);
  if (!u) return err('notFound');
  if (u.role === role) return ok(null);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await staffRepo.update(tx, id, { role, ...(role !== 'support' ? { teamLead: false } : {}) }); // only a sales employee can be the sales manager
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

/** Sales settings of a sales employee: sales manager (sees the team's performance) and the commission rate, % of net profit. */
export async function setStaffSales(actor: Staff, id: string, input: { teamLead?: boolean; commissionRate: string }): Promise<Result<null>> {
  const u = await staffRepo.byId(id);
  if (!u || u.role !== 'support') return err('notFound');
  const v = { teamLead: input.teamLead ?? u.teamLead, commissionRate: input.commissionRate };
  if (u.teamLead === v.teamLead && Number(u.commissionRate) === Number(v.commissionRate)) return ok(null);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await staffRepo.update(tx, id, v);
    await audit(tx, { actorType: 'staff', actorId: actor.id, action: 'staff.sales', entity: 'staff', entityId: id, diff: { from: { teamLead: u.teamLead, commissionRate: u.commissionRate }, to: v } });
  });
  return ok(null);
}

// ---------------------------------------------------------------- own email / mobile (a code to the new value; applied only when it matches)

type StaffContact = { field: 'email' | 'phone'; value: string; staffId: string };

/** Sends a code to the new email (by email) or the new mobile (by WhatsApp). Nothing changes until the code is typed back. */
export async function startStaffContactCode(st: Staff, field: 'email' | 'phone', raw: string, ctx: OtpCtx):
  Promise<Result<{ ticket: string; sentTo: string; devCode?: string }>> {
  const v = raw.trim();
  const value = field === 'email' ? (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v.toLowerCase() : null) : normalisePhone(v);
  if (!value) return err(field, undefined, 'value');
  if (value === (field === 'email' ? st.email : st.phone)) return err('same', undefined, 'value');
  const taken = await staffRepo.emailOrPhoneTaken(field === 'email' ? value : null, field === 'phone' ? value : null, st.id);
  if (taken.length) return err('taken', undefined, 'value');
  const channel = field === 'email' ? 'email' : 'whatsapp';
  const payload: StaffContact = { field, value, staffId: st.id };
  const r = await issueOtp({ identifier: `staff-verify:${value}`, destination: value, channel, purpose: 'verify', staffId: st.id, payload, ctx });
  if (!r.ok) return r;
  return ok({ ticket: r.value.ticket, sentTo: value, devCode: devCodeFor(channel, value) });
}

export async function confirmStaffContactCode(st: Staff, ticket: string, code: string): Promise<Result<{ changed: boolean }>> {
  const t = await otpTicket(ticket);
  if (!t || t.purpose !== 'verify' || t.staffId !== st.id) return err('noTicket');
  const r = await checkOtp(ticket, code, ['verify']);
  if (!r.ok) return r;
  const p = r.value.payload as StaffContact;
  if (!p || p.staffId !== st.id) return err('noTicket');
  const before = p.field === 'email' ? st.email : st.phone;
  if (p.value === before) return ok({ changed: false });
  const taken = await staffRepo.emailOrPhoneTaken(p.field === 'email' ? p.value : null, p.field === 'phone' ? p.value : null, st.id);
  if (taken.length) return err('taken');
  const db = await getDb();
  await db.transaction(async (tx) => {
    await staffRepo.update(tx, st.id, { [p.field]: p.value });
    await audit(tx, { actorType: 'staff', actorId: st.id, action: `staff.own_${p.field}`, entity: 'staff', entityId: st.id, diff: { from: before, to: p.value } });
  });
  return ok({ changed: true });
}
