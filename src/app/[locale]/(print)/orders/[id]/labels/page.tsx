import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireCustomer } from '@/modules/auth/session';
import { LabelsSheet } from '@/modules/labels/sheet';
import { ordersRepo } from '@/modules/orders/repo';

export const metadata: Metadata = { title: 'Carton labels' };

export default async function LabelsPage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ n?: string; kg?: string; cbm?: string }> }) {
  const { locale, id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const c = await requireCustomer(locale);
  const d = await ordersRepo.detail(c.id, id); // ownership check
  if (!d) notFound();
  return <LabelsSheet locale={locale} d={d} c={c} sp={await searchParams} />;
}
