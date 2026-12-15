import { TripPage } from '@/modules/pricing/trip-page';
import { requireStaff } from '@/modules/staff/session';

// Management only; always in Arabic, like the price board.
export default async function StaffNewTripPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ from?: string }> }) {
  const { locale } = await params;
  await requireStaff(locale, []);
  return <div dir="rtl" lang="ar"><TripPage lang="ar" locale={locale} base={`/${locale}/staff/pricing`} from={(await searchParams).from} /></div>;
}
