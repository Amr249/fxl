import { notFound } from 'next/navigation';
import { canPick, isUuid } from '@/modules/staff-entry/access';
import { staffNewTicketAction } from '@/modules/staff-entry/actions';
import { entryDict } from '@/modules/staff-entry/i18n';
import { CustomerPicker, pageOf, PickedCustomer } from '@/modules/staff-entry/picker';
import { entryRepo } from '@/modules/staff-entry/repo';
import { requireStaff } from '@/modules/staff/session';
import { NewTicketForm } from '@/modules/support/forms';
import { dict } from '@/modules/support/i18n';
import { supportRepo } from '@/modules/support/repo';
import { PageHead } from '@/ui';

/** A support ticket opened by an employee for a customer (who called, for example): customer → the portal's own form. */
export default async function StaffNewTicketPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ customer?: string; q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale, ['support', 'ops']);
  const d = entryDict(locale);
  const base = `/${locale}/staff/tickets/new`;
  const c = isUuid(sp.customer) ? await entryRepo.customer(sp.customer) : null;
  if (sp.customer && (!c || !canPick(me, c.ownerId))) notFound();
  const t = dict(locale);
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col">
      <PageHead title={d.newTicket} back={{ href: `/${locale}/staff/tickets`, label: d.tickets }} />
      {!c ? <CustomerPicker locale={locale} me={me} base={base} flow="ticket" q={(sp.q ?? '').trim().slice(0, 80)} page={pageOf(sp.page)} /> : (
        <div className="flex flex-col gap-5">
          <PickedCustomer locale={locale} base={base} c={c} />
          <NewTicketForm t={{ ...t, secMessage: d.ticketMessage }} locale={locale} orders={await supportRepo.customerOrders(c.id)} staff={{ customerId: c.id, action: staffNewTicketAction }} />
        </div>
      )}
    </div>
  );
}
