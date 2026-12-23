'use server';

import { revalidatePath } from 'next/cache';
import { resumeMcp } from '@/modules/mcp/oauth';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { asLocale, fill, getDict, twoLang } from '@/lib/i18n';
import { clientInfo } from '@/lib/request';
import type { Err } from '@/lib/result';
import type { FormState } from '@/modules/auth/actions';
import { channelSchema, resetSchema, verifySchema } from '@/modules/auth/schema';
import { perfDict } from '@/modules/performance/i18n';
import { dict } from './i18n';
import { addStaff, confirmStaffContactCode, requestStaffSignIn, startStaffContactCode, resendStaff, setOwnUsername, setStaffDetails, setStaffPassword, setStaffRole, setStaffSales, setStaffStatus, signInStaffPassword, verifyStaff } from './service';
import { currentStaffSessionHash, endStaffSession, getStaffTicket, requireStaff, setStaffTicket, startStaffSession } from './session';
import { staffRepo } from './repo';
import { dict as customersDict } from '@/modules/customers/i18n';
import type { ContactState } from '@/modules/customers/actions';
import type { ActionResult } from '@/ui/toast';

const loc = (fd: FormData) => asLocale(fd.get('locale'));
const authMsg = (locale: string, e: Pick<Err, 'code' | 'vars'>) => {
  const errors = getDict(locale).auth.errors as Record<string, string>;
  return fill(errors[e.code] ?? errors.send, e.vars ?? {});
};
const safe = (fd: FormData) => { const { password: _p, ...v } = values(fd); return v; };
const values = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === 'string' && !k.startsWith('$')) as [string, string][]);

// ---------------------------------------------------------------- sign-in

export async function staffSignInAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const p = resetSchema.safeParse({ identifier: fd.get('identifier'), channel: fd.get('channel') });
  if (!p.success) return { error: authMsg(locale, { code: 'badId' }), field: 'identifier', values: values(fd) };
  const { ip } = await clientInfo();
  const r = await requestStaffSignIn(p.data.identifier, p.data.channel, { ip, locale: twoLang(locale) });
  if (!r.ok) return { error: authMsg(locale, r), field: r.field, values: values(fd) };
  await setStaffTicket(r.value.ticket);
  redirect(`/${locale}/staff/verify`);
}

export async function staffPasswordSignInAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const d = dict(locale);
  const username = String(fd.get('username') ?? '').trim();
  const password = String(fd.get('password') ?? '');
  if (!username || !password) return { error: d.errors.badLogin, values: { username } };
  const r = await signInStaffPassword(username, password);
  if (!r.ok) return { error: fill(d.errors[r.code] ?? d.errors.badLogin, r.vars ?? {}), values: { username } };
  await startStaffSession(r.value.staffId, await clientInfo());
  redirect((await resumeMcp()) ?? `/${locale}/staff`);
}

export async function staffVerifyAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const ticket = await getStaffTicket();
  if (!ticket) return { error: authMsg(locale, { code: 'noTicket' }) };
  const p = verifySchema.safeParse({ code: String(fd.get('code') ?? '').replace(/\D/g, '') });
  if (!p.success) return { error: authMsg(locale, { code: 'invalid', vars: { n: '—' } }) };
  const r = await verifyStaff(ticket, p.data.code);
  if (!r.ok) return { error: authMsg(locale, r) };
  await startStaffSession(r.value.staffId, await clientInfo());
  redirect((await resumeMcp()) ?? `/${locale}/staff`);
}

export async function staffResendAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const ticket = await getStaffTicket();
  if (!ticket) return { error: authMsg(locale, { code: 'noTicket' }) };
  const ch = channelSchema.safeParse(fd.get('channel'));
  const { ip } = await clientInfo();
  const r = await resendStaff(ticket, ch.success ? ch.data : undefined, { ip, locale: twoLang(locale) });
  if (!r.ok) return { error: authMsg(locale, r) };
  await setStaffTicket(r.value.ticket);
  redirect(`/${locale}/staff/verify`);
}

export async function staffSignOutAction(fd: FormData) {
  await endStaffSession();
  redirect(`/${loc(fd)}/staff/sign-in`);
}

// ---------------------------------------------------------------- team (admin)

export type TeamState = { ok?: string; error?: string; field?: string; values?: Record<string, string> } | null;

const roleSchema = z.enum(['admin', 'ops', 'finance', 'support', 'pricing']);
const usernameSchema = z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,32}$/, 'username');
const passwordSchema = z.string().min(8, 'password').max(200, 'password');
const addSchema = z.object({
  name: z.string().trim().min(2, 'name').max(120, 'name'),
  email: z.string().trim().toLowerCase().max(160, 'email').refine((v) => !v || z.string().email().safeParse(v).success, 'email').transform((v) => v || null),
  phone: z.string().trim().max(20, 'phone').optional().transform((v) => v || null),
  role: roleSchema,
  username: usernameSchema,
  password: passwordSchema,
});

export async function addStaffAction(_: TeamState, fd: FormData): Promise<TeamState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['admin']);
  const d = dict(locale);
  const p = addSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) {
    const i = p.error.issues[0];
    return { error: d.errors[i.message] ?? d.errors.generic, field: String(i.path[0]), values: safe(fd) };
  }
  const r = await addStaff(me, p.data);
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic, field: r.field, values: safe(fd) };
  revalidatePath(`/${locale}/staff/team`);
  redirect(`/${locale}/staff/team/${r.value.id}`);
}

const detailsSchema = addSchema.pick({ name: true, email: true, phone: true, username: true });

/** Admin edits a staff member's name, work email, mobile and sign-in name. */
export async function staffDetailsAction(_: TeamState, fd: FormData): Promise<TeamState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['admin']);
  const d = dict(locale);
  const id = z.string().uuid().safeParse(fd.get('id'));
  if (!id.success) return { error: d.errors.notFound };
  const p = detailsSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) {
    const i = p.error.issues[0];
    return { error: d.errors[i.message] ?? d.errors.generic, field: String(i.path[0]), values: safe(fd) };
  }
  const r = await setStaffDetails(me, id.data, p.data);
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic, field: r.field, values: safe(fd) };
  revalidatePath(`/${locale}/staff/team`);
  revalidatePath(`/${locale}/staff/team/${id.data}`);
  return { ok: d.team.saved };
}

export async function staffUsernameAction(_: TeamState, fd: FormData): Promise<TeamState> {
  const locale = loc(fd);
  const me = await requireStaff(locale);
  const d = dict(locale);
  const u = usernameSchema.safeParse(fd.get('username'));
  if (!u.success) return { error: d.errors.username, field: 'username' };
  const r = await setOwnUsername(me, u.data);
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic, field: r.field };
  revalidatePath(`/${locale}/staff/settings`);
  return { ok: d.team.saved };
}

/** New password for a staff member: an admin for anyone, everyone for themselves. */
export async function staffPasswordAction(_: TeamState, fd: FormData): Promise<TeamState> {
  const locale = loc(fd);
  const me = await requireStaff(locale);
  const d = dict(locale);
  const id = z.string().uuid().safeParse(fd.get('id'));
  const pw = passwordSchema.safeParse(fd.get('password'));
  if (!id.success) return { error: d.errors.notFound };
  if (!pw.success) return { error: d.errors.password, field: 'password' };
  const r = await setStaffPassword(me, id.data, pw.data);
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic };
  return { ok: d.team.passwordSaved };
}

export async function staffCommandAction(_: TeamState, fd: FormData): Promise<TeamState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['admin']);
  const d = dict(locale);
  const id = z.string().uuid().safeParse(fd.get('id'));
  if (!id.success) return { error: d.errors.notFound };
  const cmd = fd.get('cmd');
  let r;
  if (cmd === 'role') {
    const role = roleSchema.safeParse(fd.get('role'));
    if (!role.success) return { error: d.errors.generic };
    r = await setStaffRole(me, id.data, role.data);
  } else if (cmd === 'disable' || cmd === 'enable') r = await setStaffStatus(me, id.data, cmd === 'disable' ? 'disabled' : 'active');
  else return { error: d.errors.generic };
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic };
  revalidatePath(`/${locale}/staff/team`);
  revalidatePath(`/${locale}/staff/team/${id.data}`);
  return { ok: d.team.saved };
}

const rateSchema = z.string().trim().regex(/^\d{1,3}(\.\d{1,2})?$/).refine((v) => Number(v) <= 100);

/** Marks a sales employee as sales manager and sets their commission rate (admin only). */
export async function staffSalesAction(_: TeamState, fd: FormData): Promise<TeamState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['admin']);
  const d = dict(locale);
  const t = perfDict(locale).staff;
  const id = z.string().uuid().safeParse(fd.get('id'));
  if (!id.success) return { error: d.errors.notFound };
  const rate = rateSchema.safeParse(fd.get('commissionRate'));
  if (!rate.success) return { error: t.badRate, field: 'commissionRate' };
  const r = await setStaffSales(me, id.data, { teamLead: fd.get('teamLead') === 'on', commissionRate: Number(rate.data).toFixed(2) });
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic };
  revalidatePath(`/${locale}/staff/team`);
  revalidatePath(`/${locale}/staff/performance`);
  return { ok: t.saved };
}

/** Sets a sales employee's commission rate only (accountant and admin); the sales-manager flag is left as it is. */
export async function staffRateAction(_: TeamState, fd: FormData): Promise<TeamState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['finance']);
  const d = dict(locale);
  const t = perfDict(locale).staff;
  const id = z.string().uuid().safeParse(fd.get('id'));
  if (!id.success) return { error: d.errors.notFound };
  const rate = rateSchema.safeParse(fd.get('commissionRate'));
  if (!rate.success) return { error: t.badRate, field: 'commissionRate' };
  const r = await setStaffSales(me, id.data, { commissionRate: Number(rate.data).toFixed(2) });
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic };
  revalidatePath(`/${locale}/staff/finance/commissions`);
  revalidatePath(`/${locale}/staff/team`);
  revalidatePath(`/${locale}/staff/performance`);
  return { ok: t.saved };
}

// ---------------------------------------------------------------- own email / mobile and devices (settings, every staff member)

const contactMsg = (locale: string, e: Pick<Err, 'code' | 'vars'>) => {
  const mine = (customersDict(locale).errors as Record<string, string>)[e.code];
  const auth = (getDict(locale).auth.errors as Record<string, string>)[e.code];
  return fill(mine ?? auth ?? customersDict(locale).errors.generic, e.vars ?? {});
};

/** A code to the new email (by email) or new mobile (by WhatsApp). */
export async function staffSendContactCodeAction(_: ContactState, fd: FormData): Promise<ContactState> {
  const locale = loc(fd);
  const me = await requireStaff(locale);
  const field = z.enum(['email', 'phone']).safeParse(fd.get('field'));
  if (!field.success) return { error: customersDict(locale).errors.generic };
  const raw = String(fd.get('value') ?? '').slice(0, 160);
  const { ip } = await clientInfo();
  const r = await startStaffContactCode(me, field.data, raw, { ip, locale: twoLang(locale) });
  if (!r.ok) return { error: contactMsg(locale, r), field: r.field, value: raw };
  return { ticket: r.value.ticket, sentTo: r.value.sentTo, devCode: r.value.devCode };
}

export async function staffConfirmContactCodeAction(_: ContactState, fd: FormData): Promise<ContactState> {
  const locale = loc(fd);
  const me = await requireStaff(locale);
  const ticket = z.string().uuid().safeParse(fd.get('ticket'));
  const code = String(fd.get('code') ?? '').replace(/\D/g, '');
  if (!ticket.success) return { error: contactMsg(locale, { code: 'noTicket' }) };
  if (!/^\d{6}$/.test(code)) return { error: contactMsg(locale, { code: 'invalid', vars: { n: '—' } }) };
  const r = await confirmStaffContactCode(me, ticket.data, code);
  if (!r.ok) return { error: contactMsg(locale, r) };
  revalidatePath(`/${locale}/staff`, 'layout');
  return { ok: customersDict(locale).account.changedOk };
}

/** Signs one of the staff member's own devices out (`id`), or all the others (no `id`). This device is never signed out here. */
export async function staffRevokeSessionAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const me = await requireStaff(locale);
  const raw = fd.get('id');
  const id = raw ? z.string().uuid().safeParse(raw) : null;
  if (id && !id.success) return { error: customersDict(locale).errors.generic };
  await staffRepo.revokeSession(me.id, id ? id.data : null, await currentStaffSessionHash());
  revalidatePath(`/${locale}/staff/settings`);
}
