import Link from '@/ui/link';
import { notFound } from 'next/navigation';
import { canPick, isUuid } from '@/modules/staff-entry/access';
import { staffProductRequestAction } from '@/modules/staff-entry/actions';
import { entryDict } from '@/modules/staff-entry/i18n';
import { CustomerPicker, pageOf, PickedCustomer, PICK_SIZE } from '@/modules/staff-entry/picker';
import { entryRepo } from '@/modules/staff-entry/repo';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { storeText } from '@/modules/store/admin-i18n';
import { Thumb } from '@/modules/store/admin-ui';
import { productBySlug, visibleProductsPage } from '@/modules/store/catalog';
import { QuoteForm } from '@/modules/store/portal-components';
import { storeDict } from '@/modules/store/portal-i18n';
import { customerQuoteRequests } from '@/modules/store/requests';
import { Card, EmptyState, PageHead, SearchBox } from '@/ui';

type Query = { customer?: string; product?: string; q?: string; page?: string };

/** A quote request on a store product, sent by an employee for a customer: customer → product → quantity and note. */
export default async function StaffNewProductRequestPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Query> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale);
  const d = entryDict(locale);
  const t = storeDict(locale);
  const base = `/${locale}/staff/store/requests/new`;
  const q = (sp.q ?? '').trim().slice(0, 80);
  const page = pageOf(sp.page);
  const c = isUuid(sp.customer) ? await entryRepo.customer(sp.customer) : null;
  if (sp.customer && (!c || !canPick(me, c.ownerId))) notFound();
  // the requests list is management's; sales come from the customer's page
  const back = me.role === 'admin' ? { href: `/${locale}/staff/store/requests`, label: d.requests }
    : c && me.role === 'support' ? { href: `/${locale}/staff/customers/${c.id}`, label: c.fullName } : undefined;
  const head = <PageHead title={d.newRequest} back={back} />;
  if (!c) return (
    <div className="mx-auto flex w-full max-w-5xl flex-col">
      {head}
      <CustomerPicker locale={locale} me={me} base={base} flow="request" q={q} page={page} />
    </div>
  );

  const here = `${base}?customer=${c.id}`;
  const product = sp.product ? await productBySlug(sp.product) : null;
  if (sp.product && !product) notFound();
  const open = product ? (await customerQuoteRequests(c.id, { productId: product.id })).some((r) => r.status === 'new') : false;
  const list = product ? null : await visibleProductsPage({ q, page, size: PICK_SIZE });
  const sd = staffDict(locale);
  const meta = (p: { brand: string | null; model: string | null }) => [p.brand, p.model].filter(Boolean).join(' · ');
  const href = (n: number) => `${here}${q ? `&q=${encodeURIComponent(q)}` : ''}${n > 1 ? `&page=${n}` : ''}`;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col">
      {head}
      <div className="flex flex-col gap-5">
        <PickedCustomer locale={locale} base={base} c={c} />
        {product && (
          <>
            <Card label={`02 · ${d.stepProduct}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-3">
                  <Thumb src={product.images[0]} label={t.noImage} />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-ink">{storeText(product.name, locale)}</span>
                    <span className="text-xs text-muted" dir="ltr">{meta(product)}</span>
                  </span>
                </span>
                <Link href={here} className="text-sm text-primary underline underline-offset-4 hover:text-accent-text">{d.changeProduct}</Link>
              </div>
            </Card>
            <Card label={`03 · ${d.stepRequest}`}>
              <QuoteForm t={{ ...t, note: d.customerNotes, openRequest: d.requestOpen }} locale={locale} slug={product.slug} hasOpen={open}
                staff={{ customerId: c.id, action: staffProductRequestAction }} />
            </Card>
          </>
        )}
        {list && (
          <Card label={`02 · ${d.stepProduct}`} pad={false}>
            <SearchBox action={base} q={q} placeholder={d.productSearch} clearLabel={sd.search.clear} keep={{ customer: c.id }} className="border-b border-line p-5 sm:p-6" />
            {list.rows.length ? (
              <ul className="flex flex-col">
                {list.rows.map((p) => (
                  <li key={p.id} className="border-b border-line last:border-0">
                    <Link href={`${here}&product=${encodeURIComponent(p.slug)}`} className="flex items-center gap-4 px-5 py-3 hover:bg-bg sm:px-6">
                      <Thumb src={p.images[0]} label={t.noImage} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] text-ink">{storeText(p.name, locale)}</span>
                        <span className="block truncate text-xs text-muted">{storeText(p.category.name, locale)}{meta(p) && <> · <bdi dir="ltr">{meta(p)}</bdi></>}</span>
                      </span>
                      <span className="text-sm text-primary">{d.pick}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <div className="p-5 sm:p-6"><EmptyState icon={q ? 'search' : 'container'} title={q ? sd.search.none : d.noProducts} /></div>}
            {list.total > PICK_SIZE && <Pager d={sd} page={page} total={list.total} size={PICK_SIZE} href={href} />}
          </Card>
        )}
      </div>
    </div>
  );
}
