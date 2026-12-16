import { RowActions } from '@/ui/table-kit';
import Link from '@/ui/link';
import { redirect } from 'next/navigation';
import { lastPage, pageHref, pageNo, PAGE_SIZE } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { SyncNotice } from '@/modules/accounting/components';
import { dict } from '@/modules/accounting/i18n';
import { accountingRepo } from '@/modules/accounting/repo';
import { SOURCES, isDay } from '@/modules/accounting/shared';
import { runSync } from '@/modules/accounting/sync';
import { fmtDate } from '@/lib/format';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Badge, ButtonLink, Card, EmptyState, Input, Money, PageHead, SearchInput, Select, Table } from '@/ui';

export default async function JournalPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ from?: string; to?: string; source?: string; q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, ['finance']);
  const t = dict(locale);
  const sync = await runSync();
  const f = {
    from: sp.from && isDay(sp.from) ? sp.from : undefined, to: sp.to && isDay(sp.to) ? sp.to : undefined,
    source: (SOURCES as readonly string[]).includes(sp.source ?? '') ? sp.source : undefined, q: searchQ(sp.q),
  };
  const page = pageNo(sp.page);
  const { rows, total } = await accountingRepo.entries({ ...f, page, size: PAGE_SIZE });
  const base = `/${locale}/staff/accounting/journal`;
  const sd = staffDict(locale);
  const href = pageHref(base, f);
  // a page past the end (the list shrank, or a typed number) goes to the last page
  if (!rows.length && total > 0 && page > 1) redirect(href(lastPage(total)));

  return (
    <>
      <PageHead label={t.label} title={t.journal.title} sub={t.journal.sub} action={<ButtonLink href={`${base}/new`} variant="accent" icon="plus">{t.journal.new}</ButtonLink>} />
      <SyncNotice sync={sync} t={t} locale={locale} />
      <Card pad={false}>
        <form className="flex flex-wrap items-end gap-2 p-5 sm:p-6">
          <SearchInput q={f.q} placeholder={t.journal.search} clearLabel={sd.search.clear} className="[&>input]:h-10 [&>input]:text-sm w-full sm:w-72" />
          <Select name="source" defaultValue={f.source ?? ''} className="h-10 w-full text-sm sm:w-44">
            <option value="">{t.journal.allSources}</option>
            {SOURCES.map((x) => <option key={x} value={x}>{t.source[x]}</option>)}
          </Select>
          <label className="flex w-full flex-col gap-1 text-xs text-muted sm:w-40">{t.from}<Input name="from" type="date" dir="ltr" defaultValue={f.from} className="h-10 text-sm" /></label>
          <label className="flex w-full flex-col gap-1 text-xs text-muted sm:w-40">{t.to}<Input name="to" type="date" dir="ltr" defaultValue={f.to} className="h-10 text-sm" /></label>
          <button className="h-10 rounded-xs bg-bg px-4 text-sm text-primary hover:bg-tint">{t.show}</button>
        </form>
        {rows.length ? (
          <Table head={[t.col.date, t.col.entryNo, t.col.source, t.col.memo, t.col.amountUsd, '']}>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap">{fmtDate(r.day, locale)}</td>
                <td><Link href={`${base}/${r.id}`} className="text-primary hover:underline"><bdi dir="ltr">{r.entryNo}</bdi></Link></td>
                <td><Badge tone={r.source === 'reversal' ? 'accent' : r.source === 'manual' ? 'primary' : 'muted'}>{t.source[r.source] ?? r.source}</Badge></td>
                <td className="max-w-md"><span dir="auto">{r.memo}</span></td>
                <td><Money amount={r.total} currency="USD" /></td>
                <td className="w-12"><RowActions locale={locale} view={`${base}/${r.id}`} /></td>
              </tr>
            ))}
          </Table>
        ) : <div className="px-5 pb-5 sm:px-6 sm:pb-6">{f.q ? <EmptyState icon="search" title={sd.search.none} /> : <EmptyState icon="document" title={t.journal.empty} />}</div>}
        <Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={href} />
      </Card>
    </>
  );
}
