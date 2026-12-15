import { redirect } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { lastPage, PAGE_SIZE, pageNo } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { entryDict } from '@/modules/staff-entry/i18n';
import { entryRepo } from '@/modules/staff-entry/repo';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import Link from '@/ui/link';
import { ButtonLink, Card, EmptyState, PageHead, SearchBox, Table } from '@/ui';

/** Customers for operations: who they are and how to reach them, and a shipment for them. The sales file (stage, notes, owner) stays in staff/customers. */
export default async function OpsCustomersPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['ops']);
  const d = entryDict(locale);
  const sd = staffDict(locale);
  const base = `/${locale}/staff/clients`;
  const q = searchQ(sp.q);
  const page = pageNo(sp.page);
  const { rows, total } = await entryRepo.search({ q: q ?? '', scope: null, page, size: PAGE_SIZE });
  const href = (p: number) => {
    const u = new URLSearchParams({ ...(q ? { q } : {}), ...(p > 1 ? { page: String(p) } : {}) }).toString();
    return u ? `${base}?${u}` : base;
  };
  if (!rows.length && total > 0 && page > 1) redirect(href(lastPage(total, PAGE_SIZE)));
  const ship = (id: string) => `/${locale}/staff/shipments/new?customer=${id}`;
  return (
    <>
      <PageHead title={d.customers} action={<ButtonLink href={`${base}/new`} variant="accent" icon="plus">{d.addCustomer}</ButtonLink>} />
      <Card pad={false}>
        <SearchBox action={base} q={q} placeholder={d.customerSearch} clearLabel={sd.search.clear} />
        {rows.length ? (
          <>
            <Table head={[d.customer, d.customerNo, d.phone, d.addedOn, '']}>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="min-w-40">
                    <Link href={ship(r.id)} className="block text-ink hover:text-primary">{r.fullName}</Link>
                    {r.companyName && <span className="block text-xs text-muted"><bdi>{r.companyName}</bdi></span>}
                  </td>
                  <td className="whitespace-nowrap"><bdi dir="ltr">{r.accountCode}</bdi></td>
                  <td className="whitespace-nowrap">{r.phone ? <bdi dir="ltr">{r.phone}</bdi> : '—'}</td>
                  <td className="whitespace-nowrap">{fmtDate(r.createdAt, locale)}</td>
                  <td className="whitespace-nowrap">
                    <div className="flex gap-2">
                      <Link href={ship(r.id)} className="rounded-xs bg-bg px-3 py-1.5 text-xs text-primary hover:bg-tint">{d.newShipment}</Link>
                      <Link href={`/${locale}/staff/orders/new?customer=${r.id}`} className="rounded-xs bg-bg px-3 py-1.5 text-xs text-primary hover:bg-tint">{d.newOrder}</Link>
                    </div>
                  </td>
                </tr>
              ))}
            </Table>
            <Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={href} />
          </>
        ) : <div className="p-5 sm:p-6"><EmptyState icon={q ? 'search' : 'user'} title={q ? d.noResults : d.noCustomers} /></div>}
      </Card>
    </>
  );
}
