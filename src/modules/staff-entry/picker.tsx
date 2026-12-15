import 'server-only';
import Link from '@/ui/link';
import { dict as staffDict } from '@/modules/staff/i18n';
import type { Staff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Card, EmptyState, Icon, Input, LiveFilter } from '@/ui';
import { pickScope } from './access';
import { NewCustomerPanel } from './components';
import type { EntryFlow } from './flows';
import { entryDict } from './i18n';
import { entryRepo } from './repo';

export const PICK_SIZE = 20;
export const pageOf = (v?: string) => Math.min(100_000, Math.max(1, Number.parseInt(v ?? '1', 10) || 1));

/**
 * First step of "new order" / "new shipment": the customers, 20 per page, narrowed by the search box; one who is not
 * registered yet is added in a side panel. Choosing a customer is a plain link back to the flow with ?customer=<id>.
 */
export async function CustomerPicker({ locale, me, base, flow, q, page }: { locale: string; me: Staff; base: string; flow: EntryFlow; q: string; page: number }) {
  const d = entryDict(locale);
  const { rows, total } = await entryRepo.search({ q, scope: pickScope(me), page, size: PICK_SIZE });
  const href = (p: number) => `${base}?${new URLSearchParams({ ...(q ? { q } : {}), ...(p > 1 ? { page: String(p) } : {}) }).toString()}`;
  return (
    <div className="flex flex-col gap-5">
      <Card label="01" title={d.pickCustomer} pad={false} action={<NewCustomerPanel d={d} locale={locale} flow={flow} base={base} />}>
        <LiveFilter action={base} className="border-b border-line p-5 sm:p-6">
          <label className="flex flex-col gap-2">
            <span className="text-xs text-muted">{d.searchLabel}</span>
            <span className="relative">
              <Icon name="search" size={18} className="pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted [inset-inline-start:14px]" />
              <Input name="q" defaultValue={q} placeholder={d.searchPh} className="ps-11" autoComplete="off" autoFocus />
            </span>
          </label>
        </LiveFilter>
        {rows.length ? (
          <>
            <ul className="flex flex-col">
              {rows.map((r) => (
                <li key={r.id} className="border-b border-line last:border-0">
                  <Link href={`${base}?customer=${r.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5 hover:bg-bg sm:px-6">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] text-ink">{r.fullName}</span>
                      <span className="block truncate text-xs text-muted"><bdi dir="ltr" className="text-accent-text">{r.accountCode}</bdi> · <bdi dir="ltr">{r.phone}</bdi>{r.companyName ? ` · ${r.companyName}` : ''}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-sm text-primary">{d.pick}<Icon name="chevron-left" size={16} className="ltr:rotate-180" /></span>
                  </Link>
                </li>
              ))}
            </ul>
            <Pager d={staffDict(locale)} page={page} total={total} size={PICK_SIZE} href={href} />
          </>
        ) : <div className="p-5 sm:p-6"><EmptyState icon="user" title={q ? d.noResults : d.noCustomers} /></div>}
      </Card>
    </div>
  );
}

/** The chosen customer, shown above the next steps, with a link back to the picker. */
export function PickedCustomer({ locale, base, c }: { locale: string; base: string; c: { fullName: string; accountCode: string; phone: string | null; companyName: string | null } }) {
  const d = entryDict(locale);
  return (
    <Card label={`01 · ${d.stepCustomer}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-lg text-ink">{c.fullName}</p>
          <p className="truncate text-xs text-muted">{d.customerNo}: <bdi dir="ltr" className="text-accent-text">{c.accountCode}</bdi>{c.phone && <> · <bdi dir="ltr">{c.phone}</bdi></>}{c.companyName ? ` · ${c.companyName}` : ''}</p>
        </div>
        <Link href={base} className="text-sm text-primary underline underline-offset-4 hover:text-accent-text">{d.change}</Link>
      </div>
    </Card>
  );
}
