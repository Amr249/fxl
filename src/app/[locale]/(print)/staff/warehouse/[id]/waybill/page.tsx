import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireStaff } from '@/modules/staff/session';
import { warehouseRepo } from '@/modules/warehouse/repo';
import { WaybillSheet } from '@/modules/warehouse/waybill-sheet';

// A receipt's waybill for the employees who work with the warehouse.
export const metadata: Metadata = { title: 'Waybill' };

export default async function StaffWaybillPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  await requireStaff(locale, ['ops', 'finance']);
  const r = /^[0-9a-f-]{36}$/i.test(id) ? await warehouseRepo.byId(id) : null;
  const c = r?.waybillAt ? await warehouseRepo.customer(r.customerId) : null;
  if (!r || !c) notFound();
  return <WaybillSheet r={r} accountCode={c.accountCode} photos={await warehouseRepo.photos([r.id])} locale={locale} back={`/${locale}/staff/warehouse/${r.id}`} />;
}
