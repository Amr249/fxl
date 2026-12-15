import { TripPage } from '@/modules/pricing/trip-page';
import { deskLang } from '@/modules/pricing/lang';
import { PRICING_DESK, requireStaff } from '@/modules/staff/session';

export default async function DeskNewTripPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ from?: string }> }) {
  const { locale } = await params;
  await requireStaff(locale, ['pricing']);
  return <TripPage lang={await deskLang()} locale={locale} base={`/${locale}/${PRICING_DESK}`} from={(await searchParams).from} />;
}
