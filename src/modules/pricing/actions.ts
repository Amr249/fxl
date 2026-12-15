'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { fill } from '@/lib/i18n';
import { PRICING_DESK, requireStaff } from '@/modules/staff/session';
import type { ActionResult } from '@/ui/toast';
import { priceLangOf, pricingDict } from './i18n';
import { PRICE_LANG_COOKIE } from './lang';
import { tripFromForm } from './parse';
import { importSchema, tripSchema } from './schema';
import { createTrip, deleteTrip, importTrips, setTripHidden, updateTrip } from './service';
import { setOwnUsername, setStaffPassword } from '@/modules/staff/service';
import { deskLang } from './lang';

export type PricingState = { ok?: string; error?: string; field?: string } | null;

// Every action is for the price updater and management only, and answers in the board's language (Arabic or Chinese),
// never with the general toast text, which only knows Arabic and English.
const loc = (v: unknown) => (v === 'en' ? 'en' : 'ar');
const uuid = z.string().uuid();
function refresh(locale: string) {
  revalidatePath(`/${locale}/staff/pricing`);
  revalidatePath(`/${locale}/${PRICING_DESK}`);
}

/** Saves one row: a new trip, or the direct edit of an existing one (with `id`). */
export async function tripSaveAction(_: PricingState, fd: FormData): Promise<PricingState> {
  const locale = loc(fd.get('locale'));
  const me = await requireStaff(locale, ['pricing']);
  const t = pricingDict(priceLangOf(fd.get('lang')));
  const { trip, problems } = tripFromForm(fd);
  if (problems.length) return { error: t.problems[problems[0]], field: problems[0] };
  const p = tripSchema.safeParse(trip);
  if (!p.success) return { error: t.errors.invalid, field: String(p.error.issues[0]?.path[0] ?? '') };
  const rawId = fd.get('id');
  if (rawId) {
    const id = uuid.safeParse(rawId);
    if (!id.success) return { error: t.errors.notFound };
    const r = await updateTrip(me, id.data, p.data);
    if (!r.ok) return { error: t.errors[r.code as keyof typeof t.errors] ?? t.errors.generic };
    refresh(locale);
    return { ok: r.value.changed ? t.ok.saved : t.ok.same };
  }
  const r = await createTrip(me, p.data);
  if (!r.ok) return { error: t.errors.generic };
  refresh(locale);
  return { ok: t.ok.created };
}

/** Hide, show or delete one trip (plain button forms). */
export async function tripCommandAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd.get('locale'));
  const me = await requireStaff(locale, ['pricing']);
  const t = pricingDict(priceLangOf(fd.get('lang')));
  const id = uuid.safeParse(fd.get('id'));
  const cmd = fd.get('cmd');
  if (!id.success || (cmd !== 'hide' && cmd !== 'show' && cmd !== 'delete')) return { error: t.errors.notFound };
  const r = cmd === 'delete' ? await deleteTrip(me, id.data) : await setTripHidden(me, id.data, cmd === 'hide');
  if (!r.ok) return { error: t.errors[r.code as keyof typeof t.errors] ?? t.errors.generic };
  refresh(locale);
  return { ok: cmd === 'delete' ? t.ok.deleted : cmd === 'hide' ? t.ok.hidden : t.ok.shown };
}

/** Publishes the previewed rows of a price sheet. The rows come from the browser, so each one is checked again here. */
export async function importTripsAction(input: { locale: string; lang: string; mode: string; rows: unknown[] }): Promise<{ ok?: string; error?: string }> {
  const locale = loc(input?.locale);
  const me = await requireStaff(locale, ['pricing']);
  const t = pricingDict(priceLangOf(input?.lang));
  const p = importSchema.safeParse({ mode: input?.mode, rows: input?.rows });
  if (!p.success) return { error: Array.isArray(input?.rows) && !input.rows.length ? t.errors.empty : t.errors.invalid };
  const r = await importTrips(me, p.data.rows, p.data.mode);
  if (!r.ok) return { error: t.errors.generic };
  refresh(locale);
  return { ok: fill(r.value.hidden ? t.ok.importedHidden : t.ok.imported, r.value) };
}

/** The desk's language switch: Arabic or Chinese, remembered in a cookie. */
export async function priceLangAction(fd: FormData) {
  const locale = loc(fd.get('locale'));
  await requireStaff(locale, ['pricing']);
  (await cookies()).set(PRICE_LANG_COOKIE, priceLangOf(fd.get('lang')), { path: '/', maxAge: 31_536_000, sameSite: 'lax' });
  revalidatePath(`/${locale}/${PRICING_DESK}`, 'layout');
}

/** The price updater's own account page (the console's settings page is closed to them): username and password. */
export async function deskUsernameAction(_: PricingState, fd: FormData): Promise<PricingState> {
  const locale = loc(fd.get('locale'));
  const me = await requireStaff(locale, ['pricing']);
  const t = pricingDict(await deskLang()).account;
  const u = z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,32}$/).safeParse(fd.get('username'));
  if (!u.success) return { error: t.badUsername, field: 'username' };
  const r = await setOwnUsername(me, u.data);
  if (!r.ok) return { error: r.code === 'usernameTaken' ? t.taken : t.failed, field: 'username' };
  revalidatePath(`/${locale}/${PRICING_DESK}/account`);
  return { ok: t.saved };
}

export async function deskPasswordAction(_: PricingState, fd: FormData): Promise<PricingState> {
  const me = await requireStaff(loc(fd.get('locale')), ['pricing']);
  const t = pricingDict(await deskLang()).account;
  const next = String(fd.get('password') ?? '');
  if (next.length < 8 || next.length > 200) return { error: t.short, field: 'password' };
  const r = await setStaffPassword(me, me.id, next);
  return r.ok ? { ok: t.passwordSaved } : { error: t.failed };
}
