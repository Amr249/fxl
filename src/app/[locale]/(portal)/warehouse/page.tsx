import { redirect } from 'next/navigation';
import { lastPage, PAGE_SIZE, pageHref, pageNo } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { requireCustomer } from '@/modules/auth/session';
import { dict as staffDict } from '@/modules/staff/i18n';
import { Pager } from '@/modules/staff/ui';
import { ReceiptPicker } from '@/modules/warehouse/components';
import { dict, SUPPLIER_RULES_ZH } from '@/modules/warehouse/i18n';
import { warehouseRepo } from '@/modules/warehouse/repo';
import { RECEIPT_STATUSES } from '@/modules/warehouse/schema';
import { n3, ReceiptCard } from '@/modules/warehouse/views';
import { ButtonLink, Card, EmptyState, Frame, Icon, PageHead, SearchBox, Stat, TabLinks } from '@/ui';

export default async function WarehousePage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; tab?: string; rp?: string; sp?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = dict(locale);
  const c = await requireCustomer(locale);
  const code = <bdi dir="ltr">{c.accountCode}</bdi>;

  const TABS = ['goods', 'address', 'rules'] as const;
  const tab = TABS.find((x) => x === sp.tab) ?? 'goods';
  const base = `/${locale}/warehouse`;

  // The reserved and shipped groups are paged lists, each with its own address parameter; a link keeps the other's page.
  // The in-stock group is a selection list: all of it is loaded (up to PICK_MAX) and the picker pages it in the browser,
  // so ticks survive a page change and more than one page can be shipped together.
  const PICK_MAX = 500;
  const KEY = { in_stock: 'page', reserved: 'rp', shipped: 'sp' } as const;
  const at = { in_stock: 1, reserved: pageNo(sp.rp), shipped: pageNo(sp.sp) };
  const q = searchQ(sp.q); // the reserved and shipped lists; the in-stock one is searched in the browser, where its ticks are kept
  const hrefOf = (k: (typeof RECEIPT_STATUSES)[number]) =>
    pageHref(base, { q, ...Object.fromEntries(RECEIPT_STATUSES.filter((o) => o !== k && at[o] > 1).map((o) => [KEY[o], at[o]])) }, KEY[k]);
  const totals = await warehouseRepo.customerTotals(c.id); // counts and sums of the whole lists, not of the page shown
  const tot = totals.find((x) => x.status === 'in_stock') ?? { n: 0, cartons: 0, kg: 0, cbm: 0 };
  const any = totals.some((x) => x.n > 0);
  const lists = tab === 'goods' && any ? await Promise.all(RECEIPT_STATUSES.map((k) => warehouseRepo.customerPage(c.id, k, at[k], k === 'in_stock' ? PICK_MAX : PAGE_SIZE, k === 'in_stock' ? undefined : q))) : [];
  // a page past the end (the list shrank, or a typed number) goes to the last page
  for (const [i, k] of RECEIPT_STATUSES.entries()) {
    if (lists[i] && !lists[i].rows.length && lists[i].total > 0 && at[k] > 1) redirect(hrefOf(k)(lastPage(lists[i].total)));
  }
  const photos = await warehouseRepo.photos(lists.flatMap((l) => l.rows.map((x) => x.r.id)), { customerView: true });
  const photosOf = (id: string) => photos.filter((p) => p.refId === id);
  const sd = staffDict(locale);

  return (
    <>
      <PageHead title={t.title} />
      <div className="flex flex-col gap-5">
        <TabLinks tabs={TABS.map((x) => ({ href: x === 'goods' ? base : `${base}?tab=${x}`, label: t.tabs[x], active: x === tab, count: x === 'goods' ? tot.n : undefined }))} />

        {tab === 'goods' && !any && (
          <EmptyState icon="warehouse" title={t.emptyTitle} action={<ButtonLink href={`${base}?tab=address`} variant="accent">{t.toAddress}</ButtonLink>} />
        )}

        {tab === 'goods' && any && (
          <>
        <Frame cols={4}>
          <Stat tone="primary" icon="warehouse" label={t.totals.receipts} value={<span dir="ltr">{tot.n}</span>} />
          <Stat icon="package" label={t.totals.cartons} value={<span dir="ltr">{tot.cartons.toLocaleString('en-US')}</span>} />
          <Stat icon="weight" label={t.totals.kg} value={<span dir="ltr">{n3(tot.kg)}</span>} />
          <Stat icon="container" label={t.totals.cbm} value={<span dir="ltr">{n3(tot.cbm)}</span>} />
        </Frame>

        {RECEIPT_STATUSES.map((k, i) => {
          const list = lists[i]?.rows ?? [];
          if (k === 'in_stock') {
            if (!list.length) return null;
            return (
              <Card key={k} title={t.groups[k]} pad={false}>
                <div className="px-5 pb-5 sm:px-6 sm:pb-6">
                <ReceiptPicker locale={locale} pager={sd.pager} size={PAGE_SIZE} noMatch={sd.search.none} receipts={list.map((x) => ({
                  id: x.r.id, find: [x.r.receiptNo, x.r.supplierName, x.r.description, x.r.courierTrackingNo].filter(Boolean).join(' '), cartons: x.r.cartons, card: <ReceiptCard r={x.r} photos={photosOf(x.r.id)} locale={locale} />,
                }))} />
                </div>
              </Card>
            );
          }
          if (!totals.some((x) => x.status === k && x.n > 0)) return null;
          const pager = <Pager d={sd} page={at[k]} total={lists[i].total} size={PAGE_SIZE} href={hrefOf(k)} />;
          return (
            <Card key={k} title={t.groups[k]} pad={false}>
              <SearchBox action={base} q={q} placeholder={t.searchGoods} clearLabel={sd.search.clear} className="px-5 pb-5 sm:px-6" />
              {!list.length && <div className="px-5 pb-5 sm:px-6 sm:pb-6"><EmptyState icon="search" title={sd.search.none} /></div>}
              <ul className="flex flex-col gap-3 px-5 pb-5 empty:hidden sm:px-6 sm:pb-6">
                {list.map((x) => (
                  <li key={x.r.id} className="rounded-xs bg-bg p-4">
                    <ReceiptCard r={x.r} photos={photosOf(x.r.id)} locale={locale} orderNo={x.orderNo} orderHref={x.r.orderId ? `/${locale}/orders/${x.r.orderId}` : undefined} />
                  </li>
                ))}
              </ul>
              {pager}
            </Card>
          );
        })}

          </>
        )}

        {tab === 'address' && (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
            <Card title={t.addressTitle}>
              <address className="rounded-xs bg-bg p-4 text-sm not-italic leading-relaxed text-ink" dir="ltr">
                {t.addressLines.map((l) => <span key={l} className="block select-all text-start">{l}</span>)}
                <span className="mt-2 block text-start">Mark: {c.accountCode}</span>
              </address>
            </Card>
            <div className="flex flex-col justify-center gap-3 rounded-xs bg-primary p-6 text-white">
              <Icon name="package" size={24} />
              <span className="text-sm text-white/85">{t.marking}</span>
              <span className="text-[34px] leading-none">{code}</span>
            </div>
          </div>
        )}

        {tab === 'rules' && (
          <Card title={t.rulesTitle}>
      <div className="grid gap-6 lg:grid-cols-3">
        {t.rules.map((g) => (
          <div key={g.title} className="flex flex-col gap-3">
            <h3 className="text-[15px] text-ink">{g.title}</h3>
            <ol className="flex flex-col gap-2 text-sm leading-relaxed text-body">
              {g.items.map((s, i) => (
                <li key={s} className="flex gap-3"><span className="tabular-nums text-accent-text" dir="ltr">{String(i + 1).padStart(2, '0')}</span><span>{s}</span></li>
              ))}
            </ol>
          </div>
        ))}
      </div>
      <details className="mt-6 rounded-xs bg-bg p-4">
        <summary className="cursor-pointer text-sm text-primary">{t.rulesZhTitle}</summary>
        <pre lang="zh" dir="ltr" className="mt-3 select-all whitespace-pre-wrap text-start font-sans text-sm leading-relaxed text-ink">{`${SUPPLIER_RULES_ZH}
唛头 Shipping Mark：${c.accountCode}`}</pre>
      </details>
          </Card>
        )}
      </div>
    </>
  );
}
