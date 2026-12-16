'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireStaff } from '@/modules/staff/session';
import type { ActionResult } from '@/ui/toast';
import { deleteArticle, getArticle, saveArticle } from './articles';
import { bulkIds, eachRow } from '@/modules/staff/bulk';
import { ARTICLE_MAX, articlesDict } from './articles-i18n';
import { asLocale } from '@/lib/i18n';

export type ArticleState = { ok?: string; error?: string; field?: string } | null;
const uuid = z.string().uuid();

/** Adds an article, or saves an existing one (with `id`). Management only. */
export async function articleSaveAction(_: ArticleState, fd: FormData): Promise<ArticleState> {
  const locale = asLocale(fd.get('locale'));
  const me = await requireStaff(locale, ['admin']);
  const t = articlesDict(locale);
  const id = String(fd.get('id') ?? '');
  if (id && !uuid.safeParse(id).success) return { error: t.errors.notFound };
  const title = String(fd.get('title') ?? '').trim().replace(/\s+/g, ' ').slice(0, 120);
  const body = String(fd.get('body') ?? '').trim().replace(/\r\n/g, '\n');
  if (!title) return { error: t.errors.title, field: 'title' };
  if (!body) return { error: t.errors.body, field: 'body' };
  if (body.length > ARTICLE_MAX) return { error: t.errors.long.replace('{n}', String(ARTICLE_MAX)), field: 'body' };
  let saved: string | null = null;
  try {
    saved = await saveArticle(me, id || null, { title, body, active: fd.get('active') === 'on', audience: fd.get('customers') === 'on' ? 'both' : 'staff' });
  } catch (e) {
    console.error('[articles]', e);
    return { error: t.errors.generic };
  }
  if (!saved) return { error: t.errors.notFound };
  revalidatePath(`/${locale}/staff/articles`, 'layout');
  if (!id) redirect(`/${locale}/staff/articles`);
  return { ok: t.saved };
}

export async function articleDeleteAction(fd: FormData): Promise<ActionResult> {
  const locale = asLocale(fd.get('locale'));
  const me = await requireStaff(locale, ['admin']);
  const t = articlesDict(locale);
  const id = uuid.safeParse(fd.get('id'));
  if (!id.success || !(await deleteArticle(me, id.data))) return { error: t.errors.notFound };
  revalidatePath(`/${locale}/staff/articles`, 'layout');
  redirect(`/${locale}/staff/articles`);
}

/** The article list's on/off select, bulk bar and delete icon (management): `active` on | off, or `cmd=delete`. */
export async function articleBulkAction(fd: FormData): Promise<ActionResult> {
  const locale = asLocale(fd.get('locale'));
  const me = await requireStaff(locale, ['admin']);
  const t = articlesDict(locale);
  const ids = bulkIds(fd);
  const del = fd.get('cmd') === 'delete';
  const active = fd.get('active');
  if (!ids || (!del && active !== 'on' && active !== 'off')) return { error: t.errors.notFound };
  const res = await eachRow(locale, ids, async (id) => {
    if (del) return (await deleteArticle(me, id)) || t.errors.notFound;
    const cur = await getArticle(id);
    if (!cur) return t.errors.notFound;
    if (cur.active === (active === 'on')) return true;
    return (await saveArticle(me, id, { title: cur.title, body: cur.body, active: active === 'on' })) ? true : t.errors.notFound;
  }, del ? undefined : t.saved);
  revalidatePath(`/${locale}/staff/articles`, 'layout');
  return res;
}
