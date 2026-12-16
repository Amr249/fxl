import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LabelsSheet } from '@/modules/labels/sheet';
import { ordersRepo } from '@/modules/orders/repo';
import { quotesRepo } from '@/modules/quotes/repo';
import { ownerScope } from '@/modules/quotes/service';
import { requireStaff } from '@/modules/staff/session';

export const metadata: Metadata = { title: 'Carton labels' };

/** The customer's carton labels (with the QR code), opened by FXL staff: shipping, support and management can print and share them too. */
export default async function StaffLabelsPage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ n?: string; kg?: string; cbm?: string }> }) {
  const { locale, id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const me = await requireStaff(locale);
  const r = await quotesRepo.staffDetail(id, ownerScope(me)); // the same access as the order page
  if (!r) notFound();
  const d = await ordersRepo.detail(r.customer.id, id);
  if (!d) notFound();
  return <LabelsSheet locale={locale} d={d} c={r.customer} sp={await searchParams} />;
}
