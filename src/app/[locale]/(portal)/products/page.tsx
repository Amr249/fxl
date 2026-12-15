import Link from '@/ui/link';
import { redirect } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { lastPage, PAGE_SIZE, pageHref, pageNo } from '@/lib/paging';
import { requireCustomer } from '@/modules/auth/session';
import { dict as staffDict } from '@/modules/staff/i18n';
import { Pager } from '@/modules/staff/ui';
import { visibleCategories, visibleProductsPage } from '@/modules/store/catalog';
import { storeDict, storeText } from '@/modules/store/portal-i18n';
import { customerQuoteRequests } from '@/modules/store/requests';
import { Badge, Button, ButtonLink, Card, EmptyState, Icon, Input, PageHead, Table, TabLinks, type BadgeTone } from '@/ui';

const TONE: Record<string, BadgeTone> = { new: 'warning', answered: 'success', closed: 'muted' };

// The store: a catalogue without prices. A product is ordered by asking for a quote on its page.
export default async function ProductsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ cat?: string | string[]; q?: string | string[]; page?: string | string[] }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const c = await requireCustomer(locale);
  const t = storeDict(locale);
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim().slice(0, 80) || undefined;
  const q = one(sp.q);
  const categories = await visibleCategories();
  const cat = categories.find((x) => x.slug === one(sp.cat))?.slug;
  const page = pageNo(sp.page);
  const [{ rows: products, total }, requests] = await Promise.all([visibleProductsPage({ category: cat, q, page, size: PAGE_SIZE }), customerQuoteRequests(c.id, { limit: 10 })]);

  const base = `/${locale}/products`;
  const href = (o: { cat?: string; q?: string }) => {
    const u = new URLSearchParams();
    if (o.cat) u.set('cat', o.cat);
    if (o.q) u.set('q', o.q);
    const s = u.toString();
    return s ? `${base}?${s}` : base;
  };
  // a page past the end goes to the last page; category tabs and the search box start again at page 1
  const pageLink = pageHref(base, { cat, q });
  if (!products.length && total > 0 && page > 1) redirect(pageLink(lastPage(total)));
  const filtered = !!(cat || q);
  // nothing to browse at all: no tabs and no search box, only the notice
  const storeEmpty = !filtered && total === 0;

  return (
    <>
      <PageHead title={t.title} sub={t.sub} />
      <div className="flex flex-col gap-4">
        {!storeEmpty && (
          <>
            {categories.length > 1 && (
              <TabLinks tabs={[
                { href: href({ q }), label: t.all, active: !cat },
                ...categories.map((x) => ({ href: href({ cat: x.slug, q }), label: storeText(x.name, locale), active: cat === x.slug })),
              ]} />
            )}
            <form action={base} method="get" role="search" className="flex flex-wrap items-center gap-2 rounded-xs bg-white p-3">
              {cat && <input type="hidden" name="cat" value={cat} />}
              <Input type="search" name="q" defaultValue={q ?? ''} maxLength={80} placeholder={t.searchPlaceholder} aria-label={t.searchLabel} className="min-w-0 flex-1 basis-56" />
              <Button type="submit" icon="search">{t.search}</Button>
              {q && <Link href={href({ cat })} className="px-3 text-sm text-muted hover:text-primary">{t.clear}</Link>}
            </form>
          </>
        )}

        {products.length ? (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {products.map((p) => {
              const name = storeText(p.name, locale);
              const summary = storeText(p.summary, locale);
              const meta = [p.brand, p.model].filter(Boolean).join(' · ');
              const to = `${base}/${encodeURIComponent(p.slug)}`;
              return (
                <li key={p.id} className="flex min-w-0 flex-col overflow-hidden rounded-xs bg-white">
                  <Link href={to} tabIndex={-1} aria-hidden className="block bg-bg">
                    {p.images[0]
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={p.images[0]} alt="" loading="lazy" className="aspect-square w-full object-cover object-top" />
                      : <span className="flex aspect-[4/3] w-full items-center justify-center text-muted"><Icon name="container" size={36} /></span>}
                  </Link>
                  <div className="flex flex-1 flex-col gap-3 p-5">
                    <p className="text-xs text-muted">{storeText(p.category.name, locale)}</p>
                    <h2 className="text-lg leading-snug text-ink"><Link href={to} className="hover:text-primary">{name}</Link></h2>
                    {meta && <p className="text-sm text-accent-text"><bdi dir="ltr">{meta}</bdi></p>}
                    {summary && <p className="line-clamp-3 text-sm leading-relaxed text-body">{summary}</p>}
                    <div className="mt-auto pt-2"><ButtonLink href={to} size="sm" variant="outline">{t.open}</ButtonLink></div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <Card>
            {filtered
              ? <EmptyState icon="search" title={t.noResults} sub={t.noResultsSub} action={<ButtonLink href={base} size="sm" variant="outline">{t.showAll}</ButtonLink>} />
              : <EmptyState icon="container" title={t.empty} sub={t.emptySub} />}
          </Card>
        )}

        {total > PAGE_SIZE && <div className="rounded-xs bg-white [&>nav]:border-t-0"><Pager d={staffDict(locale)} page={page} total={total} size={PAGE_SIZE} href={pageLink} /></div>}

        {requests.length > 0 && (
          <Card title={t.myRequests} pad={false}>
            <Table head={[t.product, t.quantity, t.date, t.statusLabel]}>
              {requests.map((r) => (
                <tr key={r.id}>
                  <td className="text-ink">
                    {r.product.hidden
                      ? storeText(r.product.name, locale)
                      : <Link href={`${base}/${encodeURIComponent(r.product.slug)}`} className="hover:text-primary">{storeText(r.product.name, locale)}</Link>}
                  </td>
                  <td><bdi dir="ltr">{r.quantity}</bdi></td>
                  <td className="whitespace-nowrap text-muted">{fmtDate(r.createdAt, locale)}</td>
                  <td><Badge tone={TONE[r.status] ?? 'muted'}>{t.status[r.status] ?? r.status}</Badge></td>
                </tr>
              ))}
            </Table>
          </Card>
        )}
      </div>
    </>
  );
}
