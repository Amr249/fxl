import { requireCustomer } from '@/modules/auth/session';
import { NewTicketForm } from '@/modules/support/forms';
import { dict } from '@/modules/support/i18n';
import { supportRepo } from '@/modules/support/repo';
import { TICKET_CATEGORIES } from '@/modules/support/schema';
import { PageHead } from '@/ui';

export default async function NewTicketPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ order?: string; category?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = dict(locale);
  const c = await requireCustomer(locale);
  const orders = await supportRepo.customerOrders(c.id);
  const defaultOrder = orders.find((o) => o.id === sp.order)?.id;
  const defaultCategory = (TICKET_CATEGORIES as readonly string[]).includes(sp.category ?? '') ? sp.category : defaultOrder ? 'order' : 'other';

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHead title={t.newTitle} sub={t.newSub} back={{ href: `/${locale}/support`, label: t.back }} />
      <NewTicketForm t={t} locale={locale} orders={orders.map((o) => ({ id: o.id, orderNo: o.orderNo }))} defaultOrder={defaultOrder} defaultCategory={defaultCategory} />
    </div>
  );
}
