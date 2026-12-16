import Link from '@/ui/link';
import { redirect } from 'next/navigation';
import { lastPage, pageHref, pageNo, PAGE_SIZE } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { EntriesTable, usd0 } from '@/modules/finance/components';
import { entryBulkAction } from '@/modules/finance/actions';
import { bulkText } from '@/modules/staff/bulk-i18n';
import { isDay, ksaDay } from '@/modules/finance/fx';
import { EntryForm } from '@/modules/finance/forms';
import { dict } from '@/modules/finance/i18n';
import { financeRepo } from '@/modules/finance/repo';
import { ENTRY_STATUSES, ensureDefaultCategories, filteredTotals, formRates, KINDS } from '@/modules/finance/service';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { ButtonLink, Card, EmptyState, Frame, Input, LiveFilter, PageHead, SearchInput, Select, Stat } from '@/ui';

type Search = { page?: string; new?: string; kind?: string; category?: string; status?: string; from?: string; to?: string; q?: string };

/** Accountant: revenues and expenses, with filters and dollar totals. */
export default async function FinanceEntriesPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Search> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale, ['finance']);
  const t = dict(locale);
  const bt = bulkText(locale);
  const e = t.entries;
  await ensureDefaultCategories();

  const filter = {
    kind: (KINDS as readonly string[]).includes(sp.kind ?? '') ? sp.kind : undefined,
    categoryId: /^\d{1,9}$/.test(sp.category ?? '') ? Number(sp.category) : undefined,
    status: (ENTRY_STATUSES as readonly string[]).includes(sp.status ?? '') ? sp.status : undefined,
    from: sp.from && isDay(sp.from) ? sp.from : undefined,
    to: sp.to && isDay(sp.to) ? sp.to : undefined,
    q: searchQ(sp.q),
  };
  const adding = sp.new === 'expense' || sp.new === 'revenue' ? sp.new : null;
  const page = pageNo(sp.page);
  const [{ rows, total }, totals, categories, accounts, rates] = await Promise.all([
    financeRepo.entriesPage(filter, page, PAGE_SIZE), filteredTotals(filter), financeRepo.categories(),
    adding ? financeRepo.cashAccounts() : Promise.resolve([]), adding ? formRates() : Promise.resolve({}),
  ]);
  const base = `/${locale}/staff/finance/entries`;
  const href = pageHref(base, { q: filter.q, kind: filter.kind, category: filter.categoryId, status: filter.status, from: filter.from, to: filter.to });
  // a page past the end (the list shrank, or a typed number) goes to the last page
  if (!rows.length && total > 0 && page > 1) redirect(href(lastPage(total)));

  return (
    <>
      <PageHead label={t.label} title={e.title} sub={e.sub}
        action={adding ? undefined : (
          <>
            <ButtonLink href={`${base}?new=revenue`} variant="outline" icon="plus">{e.newRevenue}</ButtonLink>
            <ButtonLink href={`${base}?new=expense`} variant="accent" icon="plus">{e.newExpense}</ButtonLink>
          </>
        )} />

      <Frame cols={4} className="mb-6">
        <Stat compact tone="primary" icon="cash" label={`${e.kpiRevenue} · USD`} value={<bdi dir="ltr">{usd0(totals.revenueUsd)}</bdi>} />
        <Stat compact icon="invoice" label={`${e.kpiExpense} · USD`} value={<bdi dir="ltr">{usd0(totals.expenseUsd)}</bdi>} />
        <Stat compact icon="clock" label={`${e.kpiPending} · USD`} value={<bdi dir="ltr">{usd0(totals.pendingExpenseUsd)}</bdi>} href={`${base}?kind=expense&status=pending`} />
        <Stat compact icon="percent" label={`${e.kpiNet} · USD`} value={<bdi dir="ltr">{usd0(totals.netUsd)}</bdi>} />
      </Frame>

      {adding && (
        <Card label={t.label} title={adding === 'expense' ? e.newExpense : e.newRevenue} className="mb-6"
          action={<Link href={base} className="text-sm text-muted hover:text-primary">{t.close}</Link>}>
          <EntryForm key={adding} locale={locale} kind={adding} categories={categories} accounts={accounts} rates={rates} today={ksaDay()} />
        </Card>
      )}

      <Card action={<Link href={`/${locale}/staff/finance/categories`} className="text-sm text-primary hover:text-primary-deep">{t.nav.categories}</Link>} title={e.title}>
        <LiveFilter action={base} className="mb-5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6" clear={{ label: t.clear, className: 'h-10 rounded-xs bg-bg px-4 text-sm text-primary hover:bg-tint' }}>
          <SearchInput q={filter.q} placeholder={e.searchHint} clearLabel={staffDict(locale).search.clear} className="[&>input]:h-10 [&>input]:text-sm sm:col-span-2 lg:col-span-2" />
          <Select name="kind" defaultValue={filter.kind ?? ''} aria-label={e.kind} className="h-10 text-sm">
            <option value="">{e.allKinds}</option>
            {KINDS.map((k) => <option key={k} value={k}>{t.kind[k]}</option>)}
          </Select>
          <Select name="category" defaultValue={filter.categoryId ?? ''} aria-label={e.category} className="h-10 text-sm">
            <option value="">{e.allCategories}</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{locale !== 'ar' ? c.nameEn : c.nameAr}</option>)}
          </Select>
          <Select name="status" defaultValue={filter.status ?? ''} aria-label={t.statusLabel} className="h-10 text-sm">
            <option value="">{e.allStatuses}</option>
            {ENTRY_STATUSES.map((x) => <option key={x} value={x}>{t.status[x]}</option>)}
          </Select>
          <div className="grid grid-cols-2 gap-2 sm:col-span-2 lg:col-span-2">
            <Input name="from" type="date" defaultValue={filter.from} aria-label={t.from} title={t.from} dir="ltr" className="h-10 text-sm" />
            <Input name="to" type="date" defaultValue={filter.to} aria-label={t.to} title={t.to} dir="ltr" className="h-10 text-sm" />
          </div>
        </LiveFilter>
        {!rows.length && filter.q ? <EmptyState icon="search" title={staffDict(locale).search.none} /> : <EntriesTable rows={rows} t={t} locale={locale}
          bulk={[
            // approving a pending expense is management's (the approvals page); deleting is for entries not yet approved
            ...(me.role === 'admin' ? [
              { key: 'approve', label: bt.approve, icon: 'check' as const, action: entryBulkAction, extra: { cmd: 'approve' } },
              { key: 'reject', label: bt.reject, icon: 'close' as const, action: entryBulkAction, extra: { cmd: 'reject' } },
            ] : []),
            { key: 'delete', label: bt.del, icon: 'trash', action: entryBulkAction, extra: { cmd: 'delete' }, danger: true, confirm: bt.confirmDelete },
          ]}
          del={{ action: entryBulkAction, confirm: bt.confirmDelete }} />}
        <div className="-mx-5 -mb-5 mt-5 sm:-mx-6 sm:-mb-6"><Pager d={staffDict(locale)} page={page} total={total} size={PAGE_SIZE} href={href} /></div>
      </Card>
    </>
  );
}
