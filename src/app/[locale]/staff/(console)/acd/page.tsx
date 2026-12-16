import { RowActions } from '@/ui/table-kit';
import Link from '@/ui/link';
import { redirect } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { lastPage, PAGE_SIZE, pageHref, pageNo } from '@/lib/paging';
import { acdNext } from '@/modules/acd/access';
import { AcdStatusBadge } from '@/modules/acd/card';
import { ACD_FILTERS, acdDict, type AcdFilter } from '@/modules/acd/i18n';
import { acdRepo } from '@/modules/acd/repo';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { searchQ } from '@/lib/search';
import { ButtonLink, Card, cx, EmptyState, LiveFilter, PageHead, SearchInput, Select, Table } from '@/ui';

const SIZE = PAGE_SIZE;

export default async function StaffAcdPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale, ['ops']);
  const d = acdDict(locale);
  const filter: AcdFilter = ACD_FILTERS.find((f) => f === sp.status) ?? 'open';
  const page = pageNo(sp.page);
  const q = searchQ(sp.q);
  const sd = staffDict(locale);
  const { rows, total } = await acdRepo.list({ filter, q, page, size: SIZE });
  const base = `/${locale}/staff/acd`;
  const href = pageHref(base, { status: filter !== 'open' && filter, q });
  if (!rows.length && total > 0 && page > 1) redirect(href(lastPage(total, SIZE)));
  const order = (r: (typeof rows)[number]) => <Link href={`/${locale}/staff/orders/${r.orderId}`} className="text-primary hover:text-accent-text"><bdi dir="ltr">{r.orderNo}</bdi></Link>;

  const next = (r: (typeof rows)[number]) => {
    const step = acdNext(me, r);
    return (
      <Link href={step === 'decide' ? `${base}/new?order=${r.orderId}` : `/${locale}/staff/orders/${r.orderId}#acd`}
        className={cx('inline-block rounded-xs px-3 py-1.5 text-xs whitespace-nowrap', step === 'view' ? 'bg-bg text-primary hover:bg-tint' : 'bg-primary text-white hover:bg-primary-deep')}>{d.next[step]}</Link>
    );
  };

  return (
    <>
      <PageHead title={d.title} action={<ButtonLink href={`${base}/new`} variant="accent" icon="plus">{d.add}</ButtonLink>} />
      <Card pad={false}>
        <LiveFilter action={base} className="flex flex-col gap-3 border-b border-line p-5 sm:flex-row sm:items-center sm:p-6">
          <SearchInput q={q} placeholder={d.search} clearLabel={sd.search.clear} className="sm:max-w-md sm:flex-1" />
          <Select name="status" defaultValue={filter} aria-label={d.status} className="sm:w-52">
            {ACD_FILTERS.map((f) => <option key={f} value={f}>{d.filters[f] ?? d.statuses[f]}</option>)}
          </Select>
        </LiveFilter>

        {rows.length ? (
          <>
            {/* phones: cards */}
            <ul className="flex flex-col md:hidden">
              {rows.map((r) => (
                <li key={r.id} className="flex flex-col gap-2 border-b border-line px-5 py-4 last:border-0">
                  <span className="flex flex-wrap items-center justify-between gap-3 text-[15px]">{order(r)}<AcdStatusBadge status={r.status} locale={locale} /></span>
                  <span className="text-sm text-ink">{r.customer}</span>
                  <span className="text-xs text-muted">{r.by ? `${d.byLabel}: ${d.by[r.by] ?? r.by} · ` : ''}{r.assignee ?? d.nobody} · {fmtDate(r.updatedAt, locale)}</span>
                  <span>{next(r)}</span>
                </li>
              ))}
            </ul>
            <Table className="hidden md:block" head={[d.order, d.customer, d.byLabel, d.status, d.assignee, d.updated, '']}>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap">{order(r)}</td>
                  <td>{r.customer}</td>
                  <td className="whitespace-nowrap">{r.by ? d.by[r.by] ?? r.by : <span className="text-muted">—</span>}</td>
                  <td><AcdStatusBadge status={r.status} locale={locale} /></td>
                  <td className="whitespace-nowrap">{r.assignee ?? <span className="text-muted">{d.nobody}</span>}</td>
                  <td className="whitespace-nowrap">{fmtDate(r.updatedAt, locale)}</td>
                  <td>{acdNext(me, r) === 'view' ? <RowActions locale={locale} view={`/${locale}/staff/orders/${r.orderId}#acd`} /> : next(r)}</td>
                </tr>
              ))}
            </Table>
            <Pager d={sd} page={page} total={total} size={SIZE} href={href} />
          </>
        ) : <div className="p-5 sm:p-6">{q ? <EmptyState title={sd.search.none} icon="search" /> : <EmptyState title={d.empty} icon="document" />}</div>}
      </Card>
    </>
  );
}
