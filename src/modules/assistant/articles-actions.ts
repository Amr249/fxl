'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireStaff } from '@/modules/staff/session';
import type { ActionResult } from '@/ui/toast';
import { deleteArticle, saveArticle } from './articles';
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
    saved = await saveArticle(me, id || null, { title, body, active: fd.get('active') === 'on' });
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
