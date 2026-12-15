import { PricingBoard } from '@/modules/pricing/board';
import { pricingDict } from '@/modules/pricing/i18n';
import { deskLang } from '@/modules/pricing/lang';
import { PRICING_DESK, requireStaff } from '@/modules/staff/session';

// The pricing desk: the one page a `pricing` user has. The same board as the admin page, in the desk's language.
export default async function PricingDeskPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ dest?: string; load?: string; status?: string }> }) {
  const { locale } = await params;
  await requireStaff(locale, ['pricing']);
  const lang = await deskLang();
  return (
    <>
      <p className="mb-5 max-w-2xl text-[15px] leading-relaxed text-body">{pricingDict(lang).sub}</p>
      <PricingBoard lang={lang} locale={locale} base={`/${locale}/${PRICING_DESK}`} sp={await searchParams} />
    </>
  );
}
