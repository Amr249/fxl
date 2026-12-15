import { notFound } from 'next/navigation';
import { ClaimRules } from '@/modules/claims/components';
import { NewClaimForm } from '@/modules/claims/forms';
import { dict } from '@/modules/claims/i18n';
import { claimFormOptions } from '@/modules/claims/options';
import { canPick, isUuid } from '@/modules/staff-entry/access';
import { staffNewClaimAction } from '@/modules/staff-entry/actions';
import { entryDict } from '@/modules/staff-entry/i18n';
import { CustomerPicker, pageOf, PickedCustomer } from '@/modules/staff-entry/picker';
import { entryRepo } from '@/modules/staff-entry/repo';
import { requireStaff } from '@/modules/staff/session';
import { Alert, PageHead } from '@/ui';

/** A compensation claim opened by an employee for a customer, under the same rules as the customer's own. */
export default async function StaffNewClaimPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ customer?: string; q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale, ['ops', 'support', 'finance']);
  const d = entryDict(locale);
  const base = `/${locale}/staff/claims/new`;
  const c = isUuid(sp.customer) ? await entryRepo.customer(sp.customer) : null;
  if (sp.customer && (!c || !canPick(me, c.ownerId))) notFound();
  const t = dict(locale);
  const money = me.role !== 'ops'; // operations never see the shipping price or the cap built from it
  const options = c ? await claimFormOptions(c.id, locale, money) : [];
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col">
      <PageHead title={d.newClaim} back={{ href: `/${locale}/staff/claims`, label: d.claims }} />
      {!c ? <CustomerPicker locale={locale} me={me} base={base} flow="claim" q={(sp.q ?? '').trim().slice(0, 80)} page={pageOf(sp.page)} /> : (
        <div className="flex flex-col gap-5">
          <PickedCustomer locale={locale} base={base} c={c} />
          <ClaimRules t={t} />
          {options.length
            ? <NewClaimForm t={t} locale={locale} shipments={options} staff={{ customerId: c.id, money, action: staffNewClaimAction }} />
            : <Alert tone="info">{d.noShipments}</Alert>}
        </div>
      )}
    </div>
  );
}
