'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { asLocale, fill, getDict, twoLang } from '@/lib/i18n';
import { toE164 } from '@/lib/phone';
import { clientInfo } from '@/lib/request';
import type { Err } from '@/lib/result';
import { authRepo } from '@/modules/auth/repo';
import { currentCustomer, currentSessionHash } from '@/modules/auth/session';
import { requireStaff } from '@/modules/staff/session';
import type { ActionResult } from '@/ui/toast';
import { dict } from './i18n';
import { addressesRepo, customersRepo } from './repo';
import { confirmContactCode, setCustomerStatus, startContactCode } from './service';

export type AccountState = { ok?: string; error?: string } | null;

const profileSchema = z.object({
  fullName: z.string().trim().min(3).max(120),
  companyName: z.string().trim().max(160).optional(),
  otpChannel: z.enum(['whatsapp', 'email']),
  locale: z.enum(['ar', 'en', 'zh']),
});

const s = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
const addressSchema = z.object({
  country: z.enum(['SA', 'SD']),
  label: s(60),
  recipientName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(6).max(20),
  cityId: z.coerce.number().int().positive(),
  district: s(120), street: s(160), buildingNo: s(10), additionalNo: s(10), postalCode: s(10),
  shortAddress: z.string().trim().toUpperCase().regex(/^[A-Z]{4}\d{4}$/).optional().or(z.literal('').transform(() => undefined)),
  addressText: s(500), mapUrl: z.string().trim().url().max(500).optional().or(z.literal('').transform(() => undefined)),
  isDefault: z.literal('on').optional(),
}).superRefine((v, ctx) => {
  // KSA national address needs district, street, building and postal code; Sudan uses a free-form address.
  if (v.country === 'SA') for (const k of ['district', 'street', 'buildingNo', 'postalCode'] as const) if (!v[k]) ctx.addIssue({ code: 'custom', path: [k], message: k });
  if (v.country === 'SD' && !v.addressText) ctx.addIssue({ code: 'custom', path: ['addressText'], message: 'addressText' });
});

async function me(fd: FormData) {
  const locale = asLocale(fd.get('locale'));
  const c = await currentCustomer();
  if (!c) redirect(`/${locale}/sign-in`);
  return { c, locale, t: getDict(locale) };
}

export async function saveProfileAction(_: AccountState, fd: FormData): Promise<AccountState> {
  const { c, locale, t } = await me(fd);
  const p = profileSchema.safeParse({ ...Object.fromEntries(fd), locale });
  if (!p.success) return { error: dict(locale).errors.name };
  await customersRepo.updateProfile(c.id, { ...p.data, companyName: p.data.companyName || null });
  revalidatePath(`/${locale}`, 'layout');
  return { ok: t.account.saved };
}

export async function addAddressAction(_: AccountState, fd: FormData): Promise<AccountState> {
  const { c, locale, t } = await me(fd);
  const p = addressSchema.safeParse(Object.fromEntries([...fd.entries()].filter(([k]) => !k.startsWith('$'))));
  if (!p.success) {
    const f = String(p.error.issues[0].path[0]);
    return { error: `${t.common.required}: ${(t.account as Record<string, string>)[{ buildingNo: 'building', postalCode: 'postal', cityId: 'city', recipientName: 'recipient', phone: 'deliveryPhone', shortAddress: 'short' }[f] ?? f] ?? f}` };
  }
  const phone = toE164(p.data.country, p.data.phone);
  if (!phone) return { error: t.auth.errors.phone };
  await addressesRepo.insert({ ...p.data, phone, customerId: c.id, isDefault: p.data.isDefault === 'on', shortAddress: p.data.shortAddress ?? null, mapUrl: p.data.mapUrl ?? null });
  revalidatePath(`/${locale}/account`);
  return { ok: t.account.saved };
}

export async function addressCommandAction(fd: FormData): Promise<ActionResult> {
  const { c, locale } = await me(fd);
  const id = String(fd.get('id'));
  if (fd.get('cmd') === 'default') await addressesRepo.setDefault(c.id, id);
  // an address used by an order stays: the refusal is the toast (a redirect would read as "done")
  if (fd.get('cmd') === 'delete' && !(await addressesRepo.remove(c.id, id))) return { error: dict(locale).account.inUse };
  revalidatePath(`/${locale}/account`);
}

export async function saveNotifyAction(_: AccountState, fd: FormData): Promise<AccountState> {
  const { c, locale, t } = await me(fd);
  await customersRepo.setNotify(c.id, { notifyWhatsapp: fd.get('notifyWhatsapp') === 'on', notifyEmail: fd.get('notifyEmail') === 'on' });
  revalidatePath(`/${locale}/account`);
  return { ok: t.account.saved };
}

// ---------------------------------------------------------------- verify / change email or phone (OTP, purpose = verify)

export type ContactState = { ok?: string; error?: string; field?: string; ticket?: string; sentTo?: string; devCode?: string; value?: string } | null;

const message = (locale: string, e: Pick<Err, 'code' | 'vars'>) => {
  const mine = dict(locale).errors[e.code];
  const auth = (getDict(locale).auth.errors as Record<string, string>)[e.code];
  return fill(mine ?? auth ?? dict(locale).errors.generic, e.vars ?? {});
};
const contactField = z.enum(['email', 'phone']);

/** Sends a code to the current contact (verify) or to the new value typed in `value` (change). */
export async function sendContactCodeAction(_: ContactState, fd: FormData): Promise<ContactState> {
  const { c, locale } = await me(fd);
  const field = contactField.safeParse(fd.get('field'));
  if (!field.success) return { error: dict(locale).errors.generic };
  const raw = fd.has('value') ? String(fd.get('value') ?? '').slice(0, 160) : null;
  const { ip } = await clientInfo();
  const r = await startContactCode(c, field.data, raw, { ip, locale: twoLang(locale) });
  if (!r.ok) return { error: message(locale, r), field: r.field, value: raw ?? undefined };
  return { ticket: r.value.ticket, sentTo: r.value.sentTo, devCode: r.value.devCode };
}

export async function confirmContactCodeAction(_: ContactState, fd: FormData): Promise<ContactState> {
  const { c, locale } = await me(fd);
  const ticket = z.string().uuid().safeParse(fd.get('ticket'));
  const code = String(fd.get('code') ?? '').replace(/\D/g, '');
  if (!ticket.success) return { error: message(locale, { code: 'noTicket' }) };
  if (!/^\d{6}$/.test(code)) return { error: message(locale, { code: 'invalid', vars: { n: '—' } }) };
  const r = await confirmContactCode(c, ticket.data, code);
  if (!r.ok) return { error: message(locale, r) };
  revalidatePath(`/${locale}`, 'layout');
  return { ok: r.value.changed ? dict(locale).account.changedOk : dict(locale).account.verifiedOk };
}

// ---------------------------------------------------------------- sessions

export async function revokeSessionAction(fd: FormData): Promise<ActionResult> {
  const { c, locale } = await me(fd);
  const id = z.string().uuid().safeParse(fd.get('id'));
  if (!id.success) return { error: dict(locale).errors.generic };
  await authRepo.revokeSessionById(c.id, id.data);
  revalidatePath(`/${locale}/account`);
}

export async function signOutOthersAction(fd: FormData): Promise<ActionResult> {
  const { c, locale } = await me(fd);
  const keep = await currentSessionHash();
  if (!keep) return { error: dict(locale).errors.generic };
  await authRepo.revokeOtherSessions(c.id, keep);
  revalidatePath(`/${locale}/account`);
}

// ---------------------------------------------------------------- staff: block / unblock

export async function customerStatusAction(fd: FormData): Promise<ActionResult> {
  const locale = asLocale(fd.get('locale'));
  const st = await requireStaff(locale, ['admin', 'support']);
  const id = z.string().uuid().safeParse(fd.get('id'));
  const status = z.enum(['active', 'blocked']).safeParse(fd.get('status'));
  const e = dict(locale).errors;
  if (!id.success || !status.success) return { error: e.generic };
  const r = await setCustomerStatus(st, id.data, status.data);
  if (!r.ok) return { error: e[r.code] ?? e.generic };
  revalidatePath(`/${locale}/staff/customers/${id.data}`);
  revalidatePath(`/${locale}/staff/customers`);
}
