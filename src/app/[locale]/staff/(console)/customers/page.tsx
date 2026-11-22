import Link from 'next/link';
import { fmtDate } from '@/lib/format';
import { getDict } from '@/lib/i18n';
import { dict } from '@/modules/customers/i18n';
import { customersAdminRepo } from '@/modules/customers/repo';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Badge, Button, Card, EmptyState, Icon, Input, PageHead, TabLinks, Table } from '@/ui';

const SIZE = 20;

export default async function StaffCustomersPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale);
  const t = getDict(locale);
  const d = dict(locale).staff;
  const sd = staffDict(locale);
  const q = (sp.q ?? '').trim().slice(0, 80);
  const status = sp.status === 'active' || sp.status === 'blocked' ? sp.status : undefined;
  const page = Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1);
  const { rows, total } = await customersAdminRepo.search({ q: q || undefined, status, page, size: SIZE });
  const base = `/${locale}/staff/customers`;
  const href = (o: { status?: string; page?: number }) => {
    const u = new URLSearchParams();
    if (q) u.set('q', q);
    if (o.status) u.set('status', o.status);
    if (o.page && o.page > 1) u.set('page', String(o.page));
    const s = u.toString();
    return s ? `${base}?${s}` : base;
  };
  const countries = t.countries as Record<string, string>;
  const dot = (on: Date | null) => <span className={on ? 'size-1.5 shrink-0 rounded-full bg-success' : 'size-1.5 shrink-0 rounded-full bg-line'} />;

  return (
    <>
      <PageHead label={d.label} title={d.title} sub={d.sub} />

      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center">
        <form action={base} className="flex flex-1 gap-2">
          {status && <input type="hidden" name="status" value={status} />}
          <label className="relative flex-1">
            <span className="sr-only">{d.search}</span>
            <Icon name="search" size={18} className="pointer-events-none absolute top-1/2 start-4 -translate-y-1/2 text-muted" />
            <Input name="q" defaultValue={q} placeholder={d.placeholder} className="bg-white ps-11" />
          </label>
          <Button icon="search">{d.search}</Button>
        </form>
        <TabLinks tabs={[
          { href: href({}), label: d.all, active: !status },
          { href: href({ status: 'active' }), label: d.active, active: status === 'active' },
          { href: href({ status: 'blocked' }), label: d.blocked, active: status === 'blocked' },
        ]} />
      </div>

      <Card pad={false}>
        {rows.length ? (
          <>
            {/* phones: cards */}
            <ul className="flex flex-col md:hidden">
              {rows.map((c) => (
                <li key={c.id} className="border-b border-line last:border-0">
                  <Link href={`${base}/${c.id}`} className="flex flex-col gap-1.5 px-5 py-4 hover:bg-bg">
                    <span className="flex items-center justify-between gap-3">
                      <span className="truncate text-[15px] text-ink">{c.fullName}</span>
                      <Badge tone={c.status === 'active' ? 'primary' : 'accent'}>{c.status === 'active' ? d.active : d.blocked}</Badge>
                    </span>
                    <span className="text-xs text-muted"><bdi dir="ltr" className="text-accent-text">{c.accountCode}</bdi>{c.companyName && ` · ${c.companyName}`}</span>
                    <span className="truncate text-xs text-body"><bdi dir="ltr">{c.phone}</bdi> · <bdi dir="ltr">{c.email}</bdi></span>
                  </Link>
                </li>
              ))}
            </ul>
            <Table className="hidden md:block" head={[d.colCustomer, d.colContact, d.colCountry, d.colOrders, d.colJoined, d.colStatus]}>
              {rows.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link href={`${base}/${c.id}`} className="flex flex-col gap-0.5 hover:text-primary">
                      <span className="text-ink">{c.fullName}</span>
                      <span className="text-xs text-muted"><bdi dir="ltr" className="text-accent-text">{c.accountCode}</bdi>{c.companyName && ` · ${c.companyName}`}</span>
                    </Link>
                  </td>
                  <td>
                    <span className="flex items-center gap-2">{dot(c.phoneVerifiedAt)}<bdi dir="ltr">{c.phone}</bdi></span>
                    <span className="flex items-center gap-2 text-xs text-muted">{dot(c.emailVerifiedAt)}<bdi dir="ltr">{c.email}</bdi></span>
                  </td>
                  <td className="whitespace-nowrap">{countries[c.country] ?? c.country}</td>
                  <td className="tabular-nums">{c.orders}</td>
                  <td className="whitespace-nowrap text-muted">{fmtDate(c.createdAt, locale)}</td>
                  <td><Badge tone={c.status === 'active' ? 'primary' : 'accent'}>{c.status === 'active' ? d.active : d.blocked}</Badge></td>
                </tr>
              ))}
            </Table>
            <Pager d={sd} page={page} total={total} size={SIZE} href={(p) => href({ status, page: p })} />
          </>
        ) : <div className="p-5 sm:p-6"><EmptyState title={d.empty} icon="user" /></div>}
      </Card>
    </>
  );
}
