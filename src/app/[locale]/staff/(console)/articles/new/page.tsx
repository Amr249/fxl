import { articlesDict } from '@/modules/assistant/articles-i18n';
import { ArticleForm } from '@/modules/assistant/articles-ui';
import { requireStaff } from '@/modules/staff/session';
import { Card, PageHead } from '@/ui';

export default async function ArticleNewPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requireStaff(locale, ['admin']);
  const t = articlesDict(locale);
  return (
    <>
      <PageHead title={t.newOne} back={{ href: `/${locale}/staff/articles`, label: t.title }} />
      <Card className="max-w-4xl"><ArticleForm t={t} locale={locale} /></Card>
    </>
  );
}
