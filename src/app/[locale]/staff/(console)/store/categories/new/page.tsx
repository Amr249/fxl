import { requireStaff } from '@/modules/staff/session';
import { storeAdminDict } from '@/modules/store/admin-i18n';
import { storeAdminRepo } from '@/modules/store/admin-repo';
import { CategoryFormRow } from '@/modules/store/admin-ui';
import { Card, PageHead } from '@/ui';

export default async function StaffStoreCategoryNewPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requireStaff(locale, ['admin']);
  const t = storeAdminDict(locale);
  const last = Math.max(0, ...(await storeAdminRepo.categories()).map((x) => x.cat.sort));
  return (
    <>
      <PageHead title={t.categories.newOne} back={{ href: `/${locale}/staff/store/categories`, label: t.categories.title }} />
      <Card className="max-w-4xl"><CategoryFormRow t={t} locale={locale} nextSort={Math.min(9999, last + 10)} /></Card>
    </>
  );
}
