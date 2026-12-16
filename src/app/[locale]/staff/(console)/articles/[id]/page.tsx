import { notFound } from 'next/navigation';
import { getArticle } from '@/modules/assistant/articles';
import { articlesDict } from '@/modules/assistant/articles-i18n';
import { ArticleDelete, ArticleForm } from '@/modules/assistant/articles-ui';
import { requireStaff } from '@/modules/staff/session';
import { Card, PageHead } from '@/ui';

export default async function ArticlePage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  await requireStaff(locale, ['admin']);
  const t = articlesDict(locale);
  const x = /^[0-9a-f-]{36}$/i.test(id) ? await getArticle(id) : null;
  if (!x) notFound();
  return (
    <>
      <PageHead title={x.title} back={{ href: `/${locale}/staff/articles`, label: t.title }} action={<ArticleDelete t={t} locale={locale} id={x.id} />} />
      <Card className="max-w-4xl"><ArticleForm t={t} locale={locale} article={{ id: x.id, title: x.title, body: x.body, active: x.active, audience: x.audience }} /></Card>
    </>
  );
}
