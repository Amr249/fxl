import { redirect } from 'next/navigation';
import { requireStaff } from '@/modules/staff/session';
import { storeAdminDict, storeText } from '@/modules/store/admin-i18n';
import { storeAdminRepo } from '@/modules/store/admin-repo';
import { ProductForm } from '@/modules/store/admin-ui';
import { Card, PageHead } from '@/ui';

export default async function StaffStoreNewProductPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ category?: string }> }) {
  const { locale } = await params;
  await requireStaff(locale, ['admin']);
  const t = storeAdminDict(locale);
  const categories = await storeAdminRepo.categories();
  if (!categories.length) redirect(`/${locale}/staff/store/categories`);
  const wanted = (await searchParams).category;
  const categoryId = categories.find((c) => c.cat.id === wanted)?.cat.id ?? categories[0].cat.id;
  return (
    <>
      <PageHead title={t.product.newTitle} back={{ href: `/${locale}/staff/store`, label: t.back }} />
      <Card className="max-w-5xl">
        <ProductForm t={t} locale={locale} categories={categories.map((c) => ({ id: c.cat.id, name: storeText(c.cat.name, locale), hidden: c.cat.hidden }))}
          product={{ categoryId, slug: '', nameAr: '', nameEn: '', nameZh: '', summaryAr: '', summaryEn: '', brand: '', model: '', featuresAr: '', featuresEn: '', specsAr: '', specsEn: '', catalogUrl: '', internalNote: '', sort: 0, hidden: false, images: [] }} />
      </Card>
    </>
  );
}
