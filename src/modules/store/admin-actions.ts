'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireStaff } from '@/modules/staff/session';
import type { ActionResult } from '@/ui/toast';
import { put, storeAdminDict } from './admin-i18n';
import { categorySchema, linesOf, parseSpecs, productSchema, requestSchema, slugify, STORE_IMAGE_RULES } from './admin-schema';
import { deleteCategory, deleteProduct, saveCategory, saveProduct, setCategoryHidden, setProductHidden, updateRequest } from './admin-service';

export type StoreState = { ok?: string; error?: string; field?: string } | null;

// Every action here is for management only (`admin` passes; every other role is sent away by requireStaff).
const loc = (v: unknown) => (v === 'en' ? 'en' : 'ar');
const uuid = z.string().uuid();
const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
function refresh(locale: string) {
  revalidatePath(`/${locale}/staff/store`, 'layout');
}
const message = (t: ReturnType<typeof storeAdminDict>, code: string) => t.errors[code as keyof typeof t.errors] ?? t.errors.generic;

/** Adds a category, or saves an existing one (with `id`). */
export async function categorySaveAction(_: StoreState, fd: FormData): Promise<StoreState> {
  const locale = loc(fd.get('locale'));
  const me = await requireStaff(locale, ['admin']);
  const t = storeAdminDict(locale);
  const rawId = str(fd, 'id');
  if (rawId && !uuid.safeParse(rawId).success) return { error: t.errors.notFound };
  const nameEn = str(fd, 'nameEn');
  const p = categorySchema.safeParse({
    slug: slugify(str(fd, 'slug') || nameEn), nameAr: str(fd, 'nameAr'), nameEn, nameZh: str(fd, 'nameZh'),
    sort: str(fd, 'sort') || '0', hidden: fd.get('hidden') === 'on',
  });
  if (!p.success) {
    const field = String(p.error.issues[0]?.path[0] ?? '');
    return { error: field === 'slug' ? t.errors.slugBad : field === 'nameAr' ? t.errors.nameRequired : t.errors.invalid, field };
  }
  const r = await saveCategory(me, rawId || null, p.data);
  if (!r.ok) return { error: message(t, r.code), field: r.code === 'slugTaken' ? 'slug' : undefined };
  refresh(locale);
  if (r.value.created) redirect(`/${locale}/staff/store/categories`);
  return { ok: t.ok.saved };
}

export async function categoryDeleteAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd.get('locale'));
  const me = await requireStaff(locale, ['admin']);
  const t = storeAdminDict(locale);
  const id = uuid.safeParse(fd.get('id'));
  if (!id.success) return { error: t.errors.notFound };
  const r = await deleteCategory(me, id.data);
  if (!r.ok) return { error: message(t, r.code) };
  refresh(locale);
  redirect(`/${locale}/staff/store/categories`); // its page no longer exists
}

/** Adds a product (then opens its page), or saves an existing one (with `id`). */
export async function productSaveAction(_: StoreState, fd: FormData): Promise<StoreState> {
  const locale = loc(fd.get('locale'));
  const me = await requireStaff(locale, ['admin']);
  const t = storeAdminDict(locale);
  const rawId = str(fd, 'id');
  if (rawId && !uuid.safeParse(rawId).success) return { error: t.errors.notFound };

  const [specsAr, specsEn] = [parseSpecs(fd.get('specsAr')), parseSpecs(fd.get('specsEn'))];
  const bad = specsAr.badLine !== undefined ? ['specsAr', specsAr.badLine] : specsEn.badLine !== undefined ? ['specsEn', specsEn.badLine] : null;
  if (bad) return { error: put(t.errors.specLine, { line: bad[1].slice(0, 80) }), field: bad[0] };
  const images = fd.getAll('images').map(String).filter(Boolean);
  if (images.length > STORE_IMAGE_RULES.maxCount) return { error: t.errors.tooManyImages, field: 'images' };

  const [nameEn, brand, model] = [str(fd, 'nameEn'), str(fd, 'brand'), str(fd, 'model')];
  const p = productSchema.safeParse({
    categoryId: str(fd, 'categoryId'),
    slug: slugify(str(fd, 'slug') || nameEn || `${brand} ${model}`),
    nameAr: str(fd, 'nameAr'), nameEn, nameZh: str(fd, 'nameZh'),
    summaryAr: str(fd, 'summaryAr'), summaryEn: str(fd, 'summaryEn'), brand, model,
    featuresAr: linesOf(fd.get('featuresAr')), featuresEn: linesOf(fd.get('featuresEn')),
    specsAr: specsAr.specs, specsEn: specsEn.specs,
    catalogUrl: str(fd, 'catalogUrl'), internalNote: str(fd, 'internalNote'), sort: str(fd, 'sort') || '0', hidden: fd.get('hidden') === 'on', images,
  });
  if (!p.success) {
    const field = String(p.error.issues[0]?.path[0] ?? '');
    const text: Record<string, string> = { slug: t.errors.slugBad, nameAr: t.errors.nameRequired, categoryId: t.errors.noCategory, catalogUrl: t.errors.catalogUrl, images: t.errors.images };
    return { error: text[field] ?? t.errors.invalid, field };
  }
  const r = await saveProduct(me, rawId || null, p.data);
  if (!r.ok) return { error: message(t, r.code), field: r.code === 'slugTaken' ? 'slug' : r.code === 'noCategory' ? 'categoryId' : undefined };
  refresh(locale);
  if (r.value.created) redirect(`/${locale}/staff/store/${r.value.id}`);
  return { ok: r.value.changed ? t.ok.saved : t.ok.same };
}

/** Hide, show or delete one product (plain button forms). After a delete the list opens. */
export async function productCommandAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd.get('locale'));
  const me = await requireStaff(locale, ['admin']);
  const t = storeAdminDict(locale);
  const id = uuid.safeParse(fd.get('id'));
  const cmd = fd.get('cmd');
  if (!id.success || (cmd !== 'hide' && cmd !== 'show' && cmd !== 'delete')) return { error: t.errors.notFound };
  const r = cmd === 'delete' ? await deleteProduct(me, id.data) : await setProductHidden(me, id.data, cmd === 'hide');
  if (!r.ok) return { error: message(t, r.code) };
  refresh(locale);
  if (cmd === 'delete') redirect(`/${locale}/staff/store`);
  return { ok: cmd === 'hide' ? t.ok.hidden : t.ok.shown };
}

/** Status and staff note of a quote request. */
export async function requestUpdateAction(_: StoreState, fd: FormData): Promise<StoreState> {
  const locale = loc(fd.get('locale'));
  const me = await requireStaff(locale, ['admin']);
  const t = storeAdminDict(locale);
  const p = requestSchema.safeParse({ id: str(fd, 'id'), status: str(fd, 'status'), staffNote: str(fd, 'staffNote') });
  if (!p.success) return { error: t.errors.invalid, field: String(p.error.issues[0]?.path[0] ?? '') };
  const r = await updateRequest(me, p.data.id, { status: p.data.status, staffNote: p.data.staffNote });
  if (!r.ok) return { error: message(t, r.code) };
  refresh(locale);
  return { ok: r.value.changed ? t.ok.saved : t.ok.same };
}

const ids = (fd: FormData) => z.array(uuid).min(1).max(200).safeParse(fd.getAll('ids').map(String));
const BULK_T = {
  ar: { done: 'تم: {n}', some: 'تم: {n}. لم يتم: {m} (عليه طلبات عروض أسعار أو فيه منتجات، أخفه بدلاً من الحذف).' },
  en: { done: 'Done: {n}', some: 'Done: {n}. Not done: {m} (it has quote requests or products; hide it instead).' },
};

/**
 * Many products at once, from the list (ticked rows, or one row's status select / delete icon):
 * `cmd` hide | show | delete, or `hidden` = visible | hidden from the status select.
 */
export async function productBulkAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd.get('locale'));
  const me = await requireStaff(locale, ['admin']);
  const t = storeAdminDict(locale);
  const list = ids(fd);
  const raw = fd.get('cmd') ?? (fd.get('hidden') === 'hidden' ? 'hide' : fd.get('hidden') === 'visible' ? 'show' : '');
  if (!list.success || (raw !== 'hide' && raw !== 'show' && raw !== 'delete')) return { error: t.errors.notFound };
  let n = 0;
  for (const id of list.data) {
    const r = raw === 'delete' ? await deleteProduct(me, id) : await setProductHidden(me, id, raw === 'hide');
    if (r.ok) n++;
  }
  refresh(locale);
  const b = BULK_T[locale];
  if (!n) return { error: list.data.length === 1 && raw === 'delete' ? t.errors.productHasRequests ?? t.errors.generic : t.errors.generic };
  if (n < list.data.length) return { ok: b.some.replace('{n}', String(n)).replace('{m}', String(list.data.length - n)) };
  return { ok: list.data.length === 1 ? (raw === 'delete' ? t.ok.deleted : raw === 'hide' ? t.ok.hidden : t.ok.shown) : b.done.replace('{n}', String(n)) };
}

/** Many categories at once: `cmd` hide | show | delete, or `hidden` from the status select. */
export async function categoryBulkAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd.get('locale'));
  const me = await requireStaff(locale, ['admin']);
  const t = storeAdminDict(locale);
  const list = ids(fd);
  const raw = fd.get('cmd') ?? (fd.get('hidden') === 'hidden' ? 'hide' : fd.get('hidden') === 'visible' ? 'show' : '');
  if (!list.success || (raw !== 'hide' && raw !== 'show' && raw !== 'delete')) return { error: t.errors.notFound };
  let n = 0;
  let lastErr = 'generic';
  for (const id of list.data) {
    const r = raw === 'delete' ? await deleteCategory(me, id) : await setCategoryHidden(me, id, raw === 'hide');
    if (r.ok) n++; else lastErr = r.code;
  }
  refresh(locale);
  const b = BULK_T[locale];
  if (!n) return { error: message(t, lastErr) };
  if (n < list.data.length) return { ok: b.some.replace('{n}', String(n)).replace('{m}', String(list.data.length - n)) };
  return { ok: list.data.length === 1 ? (raw === 'delete' ? t.ok.deleted : raw === 'hide' ? t.ok.hidden : t.ok.shown) : b.done.replace('{n}', String(n)) };
}
