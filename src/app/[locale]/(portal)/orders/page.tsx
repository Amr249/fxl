import Link from 'next/link';
import { redirect } from 'next/navigation';
import { fill, getDict } from '@/lib/i18n';
import { requireCustomer } from '@/modules/auth/session';
import { OrdersTable, TYPE_ICON } from '@/modules/orders/components';
import { dict } from '@/modules/orders/i18n';
import { KPI, ORDER_STATUSES } from '@/modules/orders/machine';
import { ordersRepo } from '@/modules/orders/repo';
import { ORDER_TYPES } from '@/modules/orders/schema';
import { Button, ButtonLink, Card, EmptyState, Icon, Input, PageHead, Select, TabLinks, cx } from '@/ui';

const PAGE = 20;
const GROUPS: Record<string, string[]> = { draft: KPI.drafts, review: KPI.review, action: KPI.action };

export default async function OrdersPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ type?: string; status?: string; q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = getDict(locale);
  const m = dict(locale);
  const c = await requireCustomer(locale);

  const type = (ORDER_TYPES as readonly string[]).includes(sp.type ?? '') ? sp.type : undefined;
  const status = sp.status && (GROUPS[sp.status] || (ORDER_STATUSES as readonly string[]).includes(sp.status)) ? sp.status : undefined;
  const statuses = status ? (GROUPS[status] ?? [status]) : undefined;
  const q = sp.q?.trim().slice(0, 40) || undefined;
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);

  const [{ rows, total }, byType] = await Promise.all([ordersRepo.page(c.id, { type, statuses, q }, page, PAGE), ordersRepo.countByType(c.id, { statuses, q })]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const href = (p: Record<string, string | number | undefined>) => {
    const all: Record<string, string | number | undefined> = { type, status, q, ...p };
    if (all.page === 1) all.page = undefined;
    const qs = new URLSearchParams(Object.entries(all).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)])).toString();
    return `/${locale}/orders${qs ? `?${qs}` : ''}`;
  };
  if (!rows.length && total > 0 && page > pages) redirect(href({ page: pages }));
  const n = (k?: string) => byType.filter((r) => !k || r.type === k).reduce((a, r) => a + r.n, 0);
  const filtered = !!(status || q);
  const st = t.orders.status as Record<string, string>;

  return (
    <>
      <PageHead label={t.nav.orders} title={t.orders.title} sub={m.list.sub}
        action={<ButtonLink href={`/${locale}/orders/new/${type ?? 'shipping'}`} variant="accent" icon="plus">{m.list.newRequest}</ButtonLink>} />
      <div className="flex flex-col gap-5">
        <TabLinks tabs={[undefined, ...ORDER_TYPES].map((k) => ({
          href: href({ type: k ?? '', page: undefined }), active: type === k, count: n(k),
          label: <>{k && <Icon name={TYPE_ICON[k]} size={16} />}{k ? t.orders.tabs[k] : t.orders.tabs.all}</>,
        }))} />

        <Card>
          <form action={`/${locale}/orders`} className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end">
            {type && <input type="hidden" name="type" value={type} />}
            <label className="flex flex-1 flex-col gap-2">
              <span className="text-xs text-muted">{m.list.search}</span>
              <span className="relative">
                <Icon name="search" size={18} className="pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted [inset-inline-start:14px]" />
                <Input name="q" defaultValue={q} placeholder={m.list.searchPh} dir="ltr" className="ps-11 text-start" />
              </span>
            </label>
            <label className="flex flex-col gap-2 sm:w-60">
              <span className="text-xs text-muted">{t.orders.colStatus}</span>
              <Select name="status" defaultValue={status ?? ''}>
                <option value="">{m.list.allStatuses}</option>
                <optgroup label={m.list.groupsLabel}>
                  {Object.keys(GROUPS).map((g) => <option key={g} value={g}>{m.list.groups[g as keyof typeof m.list.groups]}</option>)}
                </optgroup>
                <optgroup label={m.list.statusesLabel}>
                  {ORDER_STATUSES.map((s) => <option key={s} value={s}>{st[s]}</option>)}
                </optgroup>
              </Select>
            </label>
            <Button type="submit" variant="primary" icon="filter">{m.list.filter}</Button>
          </form>

          <OrdersTable rows={rows} t={t} locale={locale} empty={filtered ? (
            <EmptyState icon="search" title={m.list.noMatch} sub={m.list.noMatchSub}
              action={<Link href={href({ status: '', q: '', page: undefined })} className="text-sm text-primary underline hover:text-accent-text">{m.list.clear}</Link>} />
          ) : undefined} />

          {total > 0 && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <p className="text-xs text-muted">{fill(m.list.total, { n: total })} · {fill(m.list.page, { p: Math.min(page, pages), n: pages })}</p>
              {pages > 1 && (
                <nav className="flex items-center gap-1" aria-label="pagination">
                  <PageLink href={page > 1 ? href({ page: page - 1 }) : undefined} label={m.list.prev} icon="chevron-right" />
                  {Array.from({ length: pages }, (_, i) => i + 1).filter((p) => p === 1 || p === pages || Math.abs(p - page) <= 1).map((p, i, arr) => (
                    <span key={p} className="flex items-center gap-1">
                      {i > 0 && p - arr[i - 1] > 1 && <span className="px-1 text-muted">…</span>}
                      <Link href={href({ page: p })} aria-current={p === page ? 'page' : undefined}
                        className={cx('grid size-9 place-items-center rounded-xs text-sm tabular-nums', p === page ? 'bg-primary text-white' : 'bg-bg text-ink hover:bg-tint')}>{p}</Link>
                    </span>
                  ))}
                  <PageLink href={page < pages ? href({ page: page + 1 }) : undefined} label={m.list.next} icon="chevron-left" />
                </nav>
              )}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}

function PageLink({ href, label, icon }: { href?: string; label: string; icon: 'chevron-left' | 'chevron-right' }) {
  const cls = 'grid size-9 place-items-center rounded-xs bg-bg text-primary';
  const glyph = <Icon name={icon} size={16} className="ltr:rotate-180" />;
  return href
    ? <Link href={href} aria-label={label} title={label} className={cx(cls, 'hover:bg-tint')}>{glyph}</Link>
    : <span aria-disabled className={cx(cls, 'opacity-40')}>{glyph}</span>;
}
