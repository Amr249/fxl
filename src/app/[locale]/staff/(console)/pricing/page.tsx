import { PricingBoard } from '@/modules/pricing/board';
import { pricingDict } from '@/modules/pricing/i18n';
import { requireStaff } from '@/modules/staff/session';
import { PageHead } from '@/ui';

// The price board inside the admin panel. Management only; always in Arabic, whatever the address language is.
export default async function StaffPricingPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ dest?: string; load?: string; status?: string }> }) {
  const { locale } = await params;
  await requireStaff(locale, []);
  const t = pricingDict('ar');
  return (
    <div dir="rtl" lang="ar">
      <PageHead title={t.title} sub={t.sub} />
      <PricingBoard lang="ar" locale={locale} base={`/${locale}/staff/pricing`} sp={await searchParams} />
    </div>
  );
}
