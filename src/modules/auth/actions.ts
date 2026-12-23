'use server';

import { redirect } from 'next/navigation';
import { asLocale, fill, getDict, twoLang } from '@/lib/i18n';
import { clientInfo } from '@/lib/request';
import type { Err } from '@/lib/result';
import { channelSchema, password as passwordRule, resetSchema, signInSchema, signUpSchema, verifySchema } from './schema';
import { requestReset, requestSignUp, resend, signInPassword, verify } from './service';
import { endSession, getTicket, setTicket, startSession } from './session';

export type FormState = { error?: string; field?: string; values?: Record<string, string> } | null;

const loc = (fd: FormData) => asLocale(fd.get('locale'));
const message = (locale: string, e: Pick<Err, 'code' | 'vars'>) => {
  const m = (getDict(locale).auth.errors as Record<string, string>)[e.code] ?? getDict(locale).auth.errors.send;
  return fill(m, e.vars ?? {});
};
// typed values come back to the form after an error; a password never does
const values = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === 'string' && !k.startsWith('$') && k !== 'password') as [string, string][]);

export async function signInAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const p = signInSchema.safeParse({ identifier: fd.get('identifier'), password: fd.get('password') });
  if (!p.success) {
    const field = String(p.error.issues[0].path[0]);
    return { error: message(locale, { code: field === 'password' ? 'passwordEmpty' : 'badId' }), field, values: values(fd) };
  }
  const r = await signInPassword(p.data.identifier, p.data.password);
  if (!r.ok) return { error: message(locale, r), field: r.code === 'noPassword' ? 'noPassword' : r.field, values: values(fd) };
  await startSession(r.value.customerId, await clientInfo(), r.value.training);
  redirect(`/${locale}/dashboard`);
}

/** Forgotten password (or none yet): a code, then the verify page asks for the new password. */
export async function resetAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const p = resetSchema.safeParse({ identifier: fd.get('identifier'), channel: fd.get('channel') });
  if (!p.success) return { error: message(locale, { code: 'badId' }), field: 'identifier', values: values(fd) };
  const { ip } = await clientInfo();
  const r = await requestReset(p.data.identifier, p.data.channel, { ip, locale: twoLang(locale) });
  if (!r.ok) return { error: message(locale, r), field: r.field, values: values(fd) };
  await setTicket(r.value.ticket);
  redirect(`/${locale}/verify`);
}

export async function signUpAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const p = signUpSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) {
    const i = p.error.issues[0];
    const field = String(i.path[0]);
    const code = { fullName: 'name', email: 'emailBad', phone: 'phone', password: String(i.message) }[field] ?? 'send';
    return { error: message(locale, { code }), field, values: values(fd) };
  }
  const { ip } = await clientInfo();
  const r = await requestSignUp(p.data, { ip, locale: twoLang(locale) });
  if (!r.ok) return { error: message(locale, r), field: r.field, values: values(fd) };
  await setTicket(r.value.ticket);
  redirect(`/${locale}/verify`);
}

export async function verifyAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const ticket = await getTicket();
  if (!ticket) return { error: message(locale, { code: 'noTicket' }) };
  const p = verifySchema.safeParse({ code: String(fd.get('code') ?? '').replace(/\D/g, '') });
  if (!p.success) return { error: message(locale, { code: 'invalid', vars: { n: '—' } }) };
  const pw = fd.get('password');
  let newPassword: string | undefined;
  if (typeof pw === 'string') {
    const q = passwordRule.safeParse(pw);
    if (!q.success) return { error: message(locale, { code: q.error.issues[0].message }), field: 'password' };
    newPassword = q.data;
  }
  const r = await verify(ticket, p.data.code, newPassword);
  if (!r.ok) return { error: message(locale, r) };
  await startSession(r.value.customerId, await clientInfo());
  redirect(`/${locale}/dashboard`);
}

export async function resendAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const ticket = await getTicket();
  if (!ticket) return { error: message(locale, { code: 'noTicket' }) };
  const ch = channelSchema.safeParse(fd.get('channel'));
  const { ip } = await clientInfo();
  const r = await resend(ticket, ch.success ? ch.data : undefined, { ip, locale: twoLang(locale) });
  if (!r.ok) return { error: message(locale, r) };
  await setTicket(r.value.ticket);
  redirect(`/${locale}/verify`);
}

export async function signOutAction(fd: FormData) {
  await endSession(fd.get('all') === '1');
  redirect(`/${loc(fd)}/sign-in`);
}
