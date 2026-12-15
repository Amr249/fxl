import Link from '@/ui/link';
import { redirect } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { searchQ } from '@/lib/search';
import { getDict } from '@/lib/i18n';
import { dict } from '@/modules/quotes/i18n';
import { quotesRepo, STAFF_QUEUES, type StaffQueue } from '@/modules/quotes/repo';
import { Route } from '@/modules/shipments/components';
import { ownerScope } from '@/modules/quotes/service';
import { entryDict } from '@/modules/staff-entry/i18n';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Badge, ButtonLink, Card, EmptyState, LiveFilter, PageHead, SearchInput, Select, StatusBadge, TabLinks } from '@/ui';

const TYPES = ['shipping', 'customs', 'purchase', 'transport'] as const;
const PER_PAGE = 20;
const SOURCES = ['portal', 'staff'] as const;

export default async function StaffOrdersPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ queue?: string; q?: string; type?: string; source?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale);
  const ownerId = ownerScope(me); // sales staff only get orders of their own customers
  const g = getDict(locale);
  const t = dict(locale).staff;
  const queue: StaffQueue = sp.queue && sp.queue in STAFF_QUEUES ? (sp.queue as StaffQueue) : 'awaiting_pricing';
  const type = (TYPES as readonly string[]).includes(sp.type ?? '') ? sp.type : undefined;
  const q = searchQ(sp.q);
  const source = SOURCES.find((x) => x === sp.source); // entered in the customer portal, or by FXL staff
  const e = entryDict(locale);
  const page = Math.max(1, Math.min(10_000, Number.parseInt(sp.page ?? '1', 10) || 1));
  const [{ rows, total }, counts] = await Promise.all([
    quotesRepo.staffList({ queue, q, type, source, page, perPage: PER_PAGE, ownerId }),
    quotesRepo.staffCounts(ownerId),
  ]);
  const base = `/${locale}/staff/orders`;
  const href = (p: Record<string, string | number | undefined>) => {
    const u = new URLSearchParams(Object.entries({ queue, q, type, source, ...p }).filter(([k, v]) => v !== undefined && v !== '' && !(k === 'page' && String(v) === '1')).map(([k, v]) => [k, String(v)]));
    return `${base}?${u.toString()}`;
  };
  // a page past the end (the list shrank, or a typed number) goes to the last page
  if (!rows.length && total > 0 && page > 1) redirect(href({ page: Math.ceil(total / PER_PAGE) }));
  const countOf = (k: StaffQueue) => {
    const st = STAFF_QUEUES[k] as readonly string[];
    return counts.filter((c) => !st.length || st.includes(c.status)).reduce((a, c) => a + c.n, 0);
  };
  const st = g.orders.status as Record<string, string>;
  const typeLabel = (k: string) => (g.orders.tabs as Record<string, string>)[k] ?? k;

  return (
    <>
      <PageHead title={t.title} action={<ButtonLink href={`${base}/new`} variant="accent" icon="plus">{e.newOrder}</ButtonLink>} />
      <div className="flex flex-col gap-5">
        <TabLinks tabs={(Object.keys(STAFF_QUEUES) as StaffQueue[]).map((k) => ({ href: href({ queue: k, page: undefined }), label: t.queues[k], active: queue === k, count: countOf(k) }))} />
        <Card>
          <LiveFilter className="mb-5 flex flex-col gap-2 sm:flex-row" action={base}>
            <input type="hidden" name="queue" value={queue} />
            <SearchInput q={q} placeholder={t.search} clearLabel={staffDict(locale).search.clear} className="sm:flex-1" />
            <Select name="type" defaultValue={type ?? ''} aria-label={g.orders.type} className="text-sm sm:w-48">
              <option value="">{t.allTypes}</option>
              {TYPES.map((k) => <option key={k} value={k}>{typeLabel(k)}</option>)}
            </Select>
            <Select name="source" defaultValue={source ?? ''} aria-label={e.source} className="text-sm sm:w-48">
              <option value="">{e.sourceAll}</option>
              <option value="portal">{e.sourcePortal}</option>
              <option value="staff">{e.sourceStaff}</option>
            </Select>
          </LiveFilter>

          {!rows.length ? <EmptyState title={q || type || source ? staffDict(locale).search.none : t.empty} icon={q ? 'search' : undefined} /> : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-xs text-muted">
                      {[t.colOrder, t.colCustomer, t.colType, t.colRoute, t.colStatus, t.colUpdated, ''].map((h, i) => <th key={i} className="whitespace-nowrap px-3 py-3 text-start font-normal">{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id} className="border-b border-line last:border-0 hover:bg-bg/60">
                        <td className="whitespace-nowrap px-3 py-3.5"><Link href={`${base}/${r.id}`} className="text-ink hover:text-primary"><bdi dir="ltr">{r.orderNo}</bdi></Link></td>
                        <td className="px-3 py-3.5"><span className="text-ink">{r.customerName}</span><span className="block text-xs text-muted"><bdi dir="ltr">{r.accountCode}</bdi>{r.company ? ` · ${r.company}` : ''}</span></td>
                        <td className="px-3 py-3.5 text-body">{typeLabel(r.type)}{r.byStaff && <> <Badge tone="primary">{e.staffMark}</Badge></>}</td>
                        <td className="px-3 py-3.5 text-sm">{r.destAr || r.destEn ? <Route r={r} locale={locale} /> : '—'}</td>
                        <td className="px-3 py-3.5"><StatusBadge status={r.status} label={st[r.status] ?? r.status} /></td>
                        <td className="whitespace-nowrap px-3 py-3.5 text-body">{fmtDate(r.updatedAt, locale, true)}</td>
                        <td className="px-3 py-3.5 text-end"><Link href={`${base}/${r.id}`} className="text-primary hover:underline">{t.open}</Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="flex flex-col gap-2 md:hidden">
                {rows.map((r) => (
                  <li key={r.id}>
                    <Link href={`${base}/${r.id}`} className="flex flex-col gap-2 rounded-xs bg-bg p-4">
                      <span className="flex items-center justify-between gap-2"><bdi dir="ltr" className="text-ink">{r.orderNo}</bdi><StatusBadge status={r.status} label={st[r.status] ?? r.status} /></span>
                      <span className="text-sm text-body">{r.customerName} · <bdi dir="ltr">{r.accountCode}</bdi></span>
                      <span className="text-xs text-muted">{typeLabel(r.type)}{r.byStaff ? ` · ${e.sourceStaff}` : ''} · {fmtDate(r.updatedAt, locale)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}

        </Card>
        {total > PER_PAGE && <Card pad={false}><Pager d={staffDict(locale)} page={page} total={total} size={PER_PAGE} href={(p) => href({ page: p })} /></Card>}
      </div>
    </>
  );
}
