import Link from '@/ui/link';
import { fmtDate } from '@/lib/format';
import { getDict } from '@/lib/i18n';
import { redirect } from 'next/navigation';
import { lastPage, PAGE_SIZE, pageHref, pageNo, pageSlice } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { adminDict } from '@/modules/admin/i18n';
import { aiConfigured } from '@/modules/ai-score/client/openrouter';
import { DistributionTable } from '@/modules/crm/components';
import { ksaDay } from '@/modules/crm/dates';
import { crmRepo } from '@/modules/crm/repo';
import { crmDictWithStages } from '@/modules/crm/stages';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Card, EmptyState, PageHead, SearchBox, Table, TabLinks } from '@/ui';

/**
 * Management only: hand new and unowned customers to employees (best AI score first), move customers from one
 * employee to another, and see how many customers each employee carries.
 */
export default async function StaffDistributionPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ from?: string; q?: string; page?: string; lp?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, []); // no role listed: only admin passes
  const d = await crmDictWithStages(locale);
  const t = d.dist;
  const countries = getDict(locale).countries as Record<string, string>;
  const owners = await crmRepo.owners();
  const from = owners.find((o) => o.id === sp.from) ?? null;
  const monthStart = new Date(`${ksaDay(new Date()).slice(0, 7)}-01T00:00:00+03:00`); // the month as it is in Saudi Arabia
  const q = searchQ(sp.q);
  const page = pageNo(sp.page);
  const [{ rows, total: found, all: total }, load, unowned] = await Promise.all([
    crmRepo.distribution(from?.id ?? null, { q, page, size: PAGE_SIZE }),
    crmRepo.load(monthStart),
    from ? crmRepo.counts(undefined, true).then((c) => c.unassigned) : null,
  ]);
  const of = (id: string) => load.find((l) => l.ownerId === id);
  const base = `/${locale}/staff/distribution`;
  const canScore = aiConfigured() || process.env.NODE_ENV !== 'production';
  // Two paged lists: the customers (?page=, cut and searched in SQL) and the load per employee (?lp=); each link keeps the other list's page.
  const staffPage = pageSlice(owners, pageNo(sp.lp));
  const sd = staffDict(locale);
  const href = pageHref(base, { from: from?.id, q, lp: staffPage.page > 1 && staffPage.page });
  // a page past the end (the list shrank, or a typed number) goes to the last page
  if (!rows.length && found > 0 && page > 1) redirect(href(lastPage(found)));

  return (
    <>
      <PageHead title={t.title} sub={t.sub} />
      <Card title={t.load} pad={false}>
        <Table head={[t.employee, t.owned, t.newMonth]}>
          {staffPage.rows.map((o) => (
            <tr key={o.id}>
              <td><Link href={`${base}?from=${o.id}`} className="text-ink hover:text-primary">{o.name}</Link></td>
              <td className="text-ink tabular-nums" dir="ltr">{of(o.id)?.owned ?? 0}</td>
              <td className="text-body tabular-nums" dir="ltr">{of(o.id)?.fresh ?? 0}</td>
            </tr>
          ))}
        </Table>
        <Pager d={sd} page={staffPage.page} total={staffPage.total} size={PAGE_SIZE} href={pageHref(base, { from: from?.id, q, page: page > 1 && page }, 'lp')} />
      </Card>

      <div className="my-5">
        <TabLinks tabs={[
          { href: base, label: d.views.unassigned, active: !from, count: unowned ?? total },
          ...owners.map((o) => ({ href: `${base}?from=${o.id}`, label: o.name, active: from?.id === o.id, count: of(o.id)?.owned ?? 0 })),
        ]} />
      </div>

      <Card title={from ? from.name : d.views.unassigned} pad={false}>
        <SearchBox action={base} q={q} placeholder={adminDict(locale).searchPh.dist} clearLabel={sd.search.clear} keep={{ from: from?.id, lp: staffPage.page > 1 && staffPage.page }} />
        {q && !rows.length ? <div className="p-5 sm:p-6"><EmptyState title={sd.search.none} icon="search" /></div> : <DistributionTable
          key={`${from?.id ?? ''}:${page}:${q ?? ''}`} d={d} locale={locale} total={total} owners={owners} from={from} canScore={canScore}
          rows={rows.map((r) => ({
            id: r.id, accountCode: r.accountCode, name: r.fullName, company: r.companyName, country: countries[r.country] ?? r.country,
            stage: r.stage, seriousness: r.seriousness, aiScore: r.aiScore, created: fmtDate(r.createdAt, locale),
          }))}
        />}
        <Pager d={sd} page={page} total={found} size={PAGE_SIZE} href={href} />
      </Card>
    </>
  );
}
