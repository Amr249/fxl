'use server';

import { redirect } from 'next/navigation';
import { fill, getDict } from '@/lib/i18n';
import { clientInfo } from '@/lib/request';
import type { Err } from '@/lib/result';
import { channelSchema, signInSchema, signUpSchema, verifySchema } from './schema';
import { requestSignIn, requestSignUp, resend, verify } from './service';
import { endSession, getTicket, setTicket, startSession } from './session';

export type FormState = { error?: string; field?: string; values?: Record<string, string> } | null;

const loc = (fd: FormData) => (fd.get('locale') === 'en' ? 'en' : 'ar');
const message = (locale: string, e: Pick<Err, 'code' | 'vars'>) => {
  const m = (getDict(locale).auth.errors as Record<string, string>)[e.code] ?? getDict(locale).auth.errors.send;
  return fill(m, e.vars ?? {});
};
const values = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === 'string' && !k.startsWith('$')) as [string, string][]);

export async function signInAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const p = signInSchema.safeParse({ identifier: fd.get('identifier'), channel: fd.get('channel') });
  if (!p.success) return { error: message(locale, { code: 'badId' }), field: 'identifier', values: values(fd) };
  const { ip } = await clientInfo();
  const r = await requestSignIn(p.data.identifier, p.data.channel, { ip, locale });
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
    const code = { fullName: 'name', email: 'emailBad', phone: 'phone' }[field] ?? 'send';
    return { error: message(locale, { code }), field, values: values(fd) };
  }
  const { ip } = await clientInfo();
  const r = await requestSignUp(p.data, { ip, locale });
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
  const r = await verify(ticket, p.data.code);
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
  const r = await resend(ticket, ch.success ? ch.data : undefined, { ip, locale });
  if (!r.ok) return { error: message(locale, r) };
  await setTicket(r.value.ticket);
  redirect(`/${locale}/verify`);
}

export async function signOutAction(fd: FormData) {
  await endSession(fd.get('all') === '1');
  redirect(`/${loc(fd)}/sign-in`);
}
