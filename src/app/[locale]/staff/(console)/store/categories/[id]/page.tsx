import { notFound } from 'next/navigation';
import { requireStaff } from '@/modules/staff/session';
import { put, storeAdminDict, storeText } from '@/modules/store/admin-i18n';
import { storeAdminRepo } from '@/modules/store/admin-repo';
import { CategoryDelete, CategoryFormRow } from '@/modules/store/admin-ui';
import { Badge, Card, PageHead, TextLink } from '@/ui';

export default async function StaffStoreCategoryPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  await requireStaff(locale, ['admin']);
  const t = storeAdminDict(locale);
  const c = t.categories;
  const row = (await storeAdminRepo.categories()).find((x) => x.cat.id === id);
  if (!row) notFound();
  const { cat, products } = row;
  return (
    <>
      <PageHead title={storeText(cat.name, locale)} back={{ href: `/${locale}/staff/store/categories`, label: c.title }}
        sub={<span className="flex flex-wrap items-center gap-3">
          <Badge tone={cat.hidden ? 'warning' : 'success'}>{cat.hidden ? t.hidden : t.visible}</Badge>
          {products > 0 ? <TextLink href={`/${locale}/staff/store?category=${cat.id}`}>{put(c.products, { n: products })}</TextLink> : <span className="text-sm text-muted">{put(c.products, { n: 0 })}</span>}
        </span>}
        action={products === 0 ? <CategoryDelete t={t} locale={locale} id={cat.id} /> : undefined} />
      <Card className="max-w-4xl">
        <CategoryFormRow t={t} locale={locale} category={{ id: cat.id, slug: cat.slug, nameAr: cat.name.ar, nameEn: cat.name.en ?? '', nameZh: cat.name.zh ?? '', sort: cat.sort, hidden: cat.hidden }} />
      </Card>
    </>
  );
}
