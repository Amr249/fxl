'use server';

import { redirect } from 'next/navigation';
import { asLocale, getDict } from '@/lib/i18n';
import { clientInfo } from '@/lib/request';
import { password as passwordRule } from './schema';
import { requestResetLink, resetWithLink, type ResetKind } from './reset-link';
import { resetDict } from './reset-i18n';

export type ResetState = { error?: string; sent?: boolean; values?: Record<string, string> } | null;

const kindOf = (fd: FormData): ResetKind => (fd.get('kind') === 'staff' ? 'staff' : 'customer');
const base = (kind: ResetKind, locale: string) => (kind === 'staff' ? `/${locale}/staff` : `/${locale}`);

/** Step 1: email a link (same answer whether or not the account exists). */
export async function requestResetLinkAction(_: ResetState, fd: FormData): Promise<ResetState> {
  const kind = kindOf(fd);
  const locale = asLocale(fd.get('locale'));
  const r = resetDict(locale);
  const identifier = String(fd.get('identifier') ?? '').trim().slice(0, 160);
  if (!identifier) return { error: r.empty };
  const { ip } = await clientInfo();
  const res = await requestResetLink(kind, identifier, { ip, locale: kind === 'staff' && locale === 'zh' ? 'en' : locale });
  if (!res.ok) return { error: res.code === 'rate' ? r.rate : r.sendFail, values: { identifier } };
  return { sent: true, values: { identifier } };
}

/** Step 2: the new password, from the link. */
export async function resetPasswordAction(_: ResetState, fd: FormData): Promise<ResetState> {
  const kind = kindOf(fd);
  const locale = asLocale(fd.get('locale'));
  const q = passwordRule.safeParse(fd.get('password'));
  if (!q.success) return { error: (getDict(locale).auth.errors as Record<string, string>)[q.error.issues[0].message] ?? resetDict(locale).empty };
  const res = await resetWithLink(kind, String(fd.get('token') ?? ''), q.data);
  if (!res.ok) return { error: resetDict(locale).bad };
  redirect(`${base(kind, locale)}/sign-in?reset=1`);
}
