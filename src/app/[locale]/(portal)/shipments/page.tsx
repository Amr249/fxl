import { redirect } from 'next/navigation';
import { searchQ } from '@/lib/search';
import { requireCustomer } from '@/modules/auth/session';
import { ShipmentList } from '@/modules/shipments/components';
import { dict } from '@/modules/shipments/i18n';
import { shipmentsRepo } from '@/modules/shipments/repo';
import { dict as staffDict } from '@/modules/staff/i18n';
import { Pager } from '@/modules/staff/ui';
import { Card, PageHead, SearchBox, TabLinks } from '@/ui';

const FILTERS = ['active', 'delivered', 'all'] as const;
const SIZE = 20;

export default async function ShipmentsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ f?: string; q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = dict(locale);
  const c = await requireCustomer(locale);
  const f = (FILTERS as readonly string[]).includes(sp.f ?? '') ? (sp.f as (typeof FILTERS)[number]) : 'active';
  const page = Math.min(100_000, Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1));
  const q = searchQ(sp.q); // looks through all of the customer's shipments in the tab
  const [rows, counts, found] = await Promise.all([shipmentsRepo.customerList(c.id, f, page, SIZE, q), shipmentsRepo.customerCounts(c.id), q ? shipmentsRepo.customerFound(c.id, f, q) : null]);
  const base = `/${locale}/shipments`;
  const total = found ?? counts[f];
  const sd = staffDict(locale);
  const href = (p: number) => `${base}?f=${f}${q ? `&q=${encodeURIComponent(q)}` : ''}${p > 1 ? `&page=${p}` : ''}`;
  // a page past the end (the list shrank, or a typed number) goes to the last page
  if (!rows.length && total > 0 && page > 1) redirect(href(Math.ceil(total / SIZE)));

  return (
    <>
      <PageHead title={t.title} />
      <div className="flex flex-col gap-5">
        <TabLinks tabs={FILTERS.map((k) => ({ href: `${base}?f=${k}`, label: t.tabs[k], active: f === k, count: counts[k] }))} />
        <Card>
          {(counts[f] > 0 || q) && <SearchBox action={base} q={q} placeholder={t.find} clearLabel={sd.search.clear} keep={{ f }} className="mb-5" />}
          <ShipmentList rows={rows} locale={locale} base={base} noMatch={q ? sd.search.none : undefined} />
        </Card>
        {total > SIZE && <Card pad={false}><Pager d={sd} page={page} total={total} size={SIZE} href={href} /></Card>}
      </div>
    </>
  );
}
