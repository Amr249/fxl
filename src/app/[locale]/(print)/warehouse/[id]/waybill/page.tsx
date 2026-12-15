import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireCustomer } from '@/modules/auth/session';
import { warehouseRepo } from '@/modules/warehouse/repo';
import { WaybillSheet } from '@/modules/warehouse/waybill-sheet';

// The customer's own waybill with the photos of the goods.
export const metadata: Metadata = { title: 'Waybill' };

export default async function WaybillPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const c = await requireCustomer(locale);
  const r = /^[0-9a-f-]{36}$/i.test(id) ? await warehouseRepo.byId(id) : null;
  if (!r || r.customerId !== c.id || !r.waybillAt) notFound();
  return <WaybillSheet r={r} accountCode={c.accountCode} photos={await warehouseRepo.photos([r.id], { customerView: true })} locale={locale} back={`/${locale}/warehouse`} />;
}
