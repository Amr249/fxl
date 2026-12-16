'use client';

import { Button, Checkbox, Field, Input, Textarea } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { ActionForm } from '@/ui/toast';
import { articleDeleteAction, articleSaveAction, type ArticleState } from './articles-actions';
import { ARTICLE_MAX, type ArticlesDict } from './articles-i18n';

/** One article: a new one (no `article`) or an existing one. */
export function ArticleForm({ t, locale, article }: { t: ArticlesDict; locale: string; article?: { id: string; title: string; body: string; active: boolean; audience: string } }) {
  const [state, onSubmit, pending] = useFormAction<ArticleState>(articleSaveAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {article && <input type="hidden" name="id" value={article.id} />}
      <Field label={t.name}><Input name="title" defaultValue={article?.title} maxLength={120} dir="auto" required aria-invalid={state?.field === 'title' ? true : undefined} /></Field>
      <Field label={t.body}><Textarea name="body" defaultValue={article?.body} rows={18} maxLength={ARTICLE_MAX} dir="auto" required aria-invalid={state?.field === 'body' ? true : undefined} /></Field>
      <Checkbox name="active" defaultChecked={article?.active ?? true} label={t.active} />
      <Checkbox name="customers" defaultChecked={article?.audience === 'both'} label={t.customers} />
      <div><SubmitButton pending={pending} variant="accent" icon={article ? 'check' : 'plus'}>{article ? t.save : t.add}</SubmitButton></div>
    </form>
  );
}

export function ArticleDelete({ t, locale, id }: { t: ArticlesDict; locale: string; id: string }) {
  return (
    <ActionForm action={articleDeleteAction} onSubmit={(e) => { if (!window.confirm(t.removeConfirm)) e.preventDefault(); }}>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="danger" size="sm" icon="close">{t.remove}</Button>
    </ActionForm>
  );
}
