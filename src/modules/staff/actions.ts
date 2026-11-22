'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { fill, getDict } from '@/lib/i18n';
import { clientInfo } from '@/lib/request';
import type { Err } from '@/lib/result';
import type { FormState } from '@/modules/auth/actions';
import { channelSchema, signInSchema, verifySchema } from '@/modules/auth/schema';
import { dict } from './i18n';
import { addStaff, requestStaffSignIn, resendStaff, setStaffRole, setStaffStatus, verifyStaff } from './service';
import { endStaffSession, getStaffTicket, requireStaff, setStaffTicket, startStaffSession } from './session';

const loc = (fd: FormData) => (fd.get('locale') === 'en' ? 'en' : 'ar');
const authMsg = (locale: string, e: Pick<Err, 'code' | 'vars'>) => {
  const errors = getDict(locale).auth.errors as Record<string, string>;
  return fill(errors[e.code] ?? errors.send, e.vars ?? {});
};
const values = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === 'string' && !k.startsWith('$')) as [string, string][]);

// ---------------------------------------------------------------- sign-in

export async function staffSignInAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const p = signInSchema.safeParse({ identifier: fd.get('identifier'), channel: fd.get('channel') });
  if (!p.success) return { error: authMsg(locale, { code: 'badId' }), field: 'identifier', values: values(fd) };
  const { ip } = await clientInfo();
  const r = await requestStaffSignIn(p.data.identifier, p.data.channel, { ip, locale });
  if (!r.ok) return { error: authMsg(locale, r), field: r.field, values: values(fd) };
  await setStaffTicket(r.value.ticket);
  redirect(`/${locale}/staff/verify`);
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
  redirect(`/${locale}/staff`);
}

export async function staffResendAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const ticket = await getStaffTicket();
  if (!ticket) return { error: authMsg(locale, { code: 'noTicket' }) };
  const ch = channelSchema.safeParse(fd.get('channel'));
  const { ip } = await clientInfo();
  const r = await resendStaff(ticket, ch.success ? ch.data : undefined, { ip, locale });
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

const roleSchema = z.enum(['admin', 'ops', 'finance', 'support']);
const addSchema = z.object({
  name: z.string().trim().min(2, 'name').max(120, 'name'),
  email: z.string().trim().toLowerCase().email('email').max(160, 'email'),
  phone: z.string().trim().max(20, 'phone').optional().transform((v) => v || null),
  role: roleSchema,
});

export async function addStaffAction(_: TeamState, fd: FormData): Promise<TeamState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['admin']);
  const d = dict(locale);
  const p = addSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) {
    const i = p.error.issues[0];
    return { error: d.errors[i.message] ?? d.errors.generic, field: String(i.path[0]), values: values(fd) };
  }
  const r = await addStaff(me, p.data);
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic, field: r.field, values: values(fd) };
  revalidatePath(`/${locale}/staff/team`);
  return { ok: d.team.added };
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
  return { ok: d.team.saved };
}
