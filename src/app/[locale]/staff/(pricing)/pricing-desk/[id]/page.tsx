import { TripPage } from '@/modules/pricing/trip-page';
import { deskLang } from '@/modules/pricing/lang';
import { PRICING_DESK, requireStaff } from '@/modules/staff/session';

export default async function DeskEditTripPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  await requireStaff(locale, ['pricing']);
  return <TripPage lang={await deskLang()} locale={locale} base={`/${locale}/${PRICING_DESK}`} id={id} />;
}
