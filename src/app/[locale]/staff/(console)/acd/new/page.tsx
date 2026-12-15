import { notFound, redirect } from 'next/navigation';
import { lastPage, PAGE_SIZE, pageHref, pageNo } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { AcdByForm } from '@/modules/acd/forms';
import { ACD_UNDECIDED, acdDict } from '@/modules/acd/i18n';
import { acdRepo } from '@/modules/acd/repo';
import { isUuid } from '@/modules/staff-entry/access';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Card, EmptyState, Icon, PageHead, SearchBox } from '@/ui';
import Link from '@/ui/link';

/** New ACD certificate: an order going to Sudan that has none yet → who obtains it → the order page, where it is worked on. */
export default async function StaffNewAcdPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ order?: string; q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['ops']);
  const d = acdDict(locale);
  const sd = staffDict(locale);
  const list = `/${locale}/staff/acd`;
  const base = `${list}/new`;
  const head = <PageHead title={d.add} back={{ href: list, label: d.title }} />;

  if (sp.order) {
    const o = isUuid(sp.order) ? await acdRepo.order(sp.order) : null;
    if (!o?.sudan) notFound();
    if (await acdRepo.byOrder(o.id)) redirect(`/${locale}/staff/orders/${o.id}#acd`);
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col">
        {head}
        <div className="flex flex-col gap-5">
          <Card label={`01 · ${d.order}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Link href={`/${locale}/staff/orders/${o.id}`} className="text-lg text-ink hover:text-primary"><bdi dir="ltr">{o.orderNo}</bdi></Link>
              <Link href={base} className="text-sm text-primary underline underline-offset-4 hover:text-accent-text">{d.changeOrder}</Link>
            </div>
          </Card>
          <Card label={`02 · ${d.card}`}><AcdByForm locale={locale} orderId={o.id} go /></Card>
        </div>
      </div>
    );
  }

  const q = searchQ(sp.q);
  const page = pageNo(sp.page);
  const { rows, total } = await acdRepo.list({ filter: ACD_UNDECIDED, q, page, size: PAGE_SIZE });
  const href = pageHref(base, { q });
  if (!rows.length && total > 0 && page > 1) redirect(href(lastPage(total, PAGE_SIZE)));
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col">
      {head}
      <Card label="01" title={d.pickOrder} pad={false}>
        <SearchBox action={base} q={q} placeholder={d.search} clearLabel={sd.search.clear} />
        {rows.length ? (
          <>
            <ul className="flex flex-col">
              {rows.map((r) => (
                <li key={r.id} className="border-b border-line last:border-0">
                  <Link href={`${base}?order=${r.orderId}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5 hover:bg-bg sm:px-6">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] text-ink"><bdi dir="ltr">{r.orderNo}</bdi></span>
                      <span className="block truncate text-xs text-muted">{r.customer} · <bdi dir="ltr">{r.accountCode}</bdi></span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-sm text-primary">{d.pick}<Icon name="chevron-left" size={16} className="ltr:rotate-180" /></span>
                  </Link>
                </li>
              ))}
            </ul>
            <Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={href} />
          </>
        ) : <div className="p-5 sm:p-6"><EmptyState icon={q ? 'search' : 'customs'} title={q ? sd.search.none : d.noOrders} /></div>}
      </Card>
    </div>
  );
}
