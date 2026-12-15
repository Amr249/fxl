import { TripPage } from '@/modules/pricing/trip-page';
import { requireStaff } from '@/modules/staff/session';

// Management only; always in Arabic, like the price board.
export default async function StaffEditTripPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  await requireStaff(locale, []);
  return <div dir="rtl" lang="ar"><TripPage lang="ar" locale={locale} base={`/${locale}/staff/pricing`} id={id} /></div>;
}
