import { pageHref, pageNo } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { dict } from '@/modules/reports/i18n';
import { currencyNote, headlines, money, periodLabel, reportSections } from '@/modules/reports/sections';
import { financeReport, isReportKind, parseAnchor, REPORT_KINDS, type ReportKind } from '@/modules/reports/service';
import { ReportSections } from '@/modules/reports/ui';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Alert, Button, ButtonLink, Card, Field, Frame, Input, PageHead, SearchBox, Stat, TabLinks, TextLink } from '@/ui';

// The accountant's reports: daily, weekly, monthly and yearly. The same data feeds the print view and the Excel file.
export default async function ReportsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale } = await params;
  await requireStaff(locale, ['finance']);
  const q = await searchParams;
  const kind: ReportKind = isReportKind(q.kind) ? q.kind : 'daily';
  const d = dict(locale);
  const r = await financeReport(kind, parseAnchor(q.day));
  const base = `/${locale}/staff/reports`;
  const at = (k: ReportKind, day: string) => `${base}?kind=${k}&day=${day}`;
  const query = `kind=${kind}&day=${r.anchor}`;
  const heads = headlines(r, locale);
  // every table of the report is paged on its own: ?p_<table>=N, and a link keeps the period and the other tables' pages
  const sections = reportSections(r, locale);
  const find = searchQ(q.q); // one box over the rows of every table; the period, the headline numbers and the files are not narrowed
  const sd = staffDict(locale);
  const pageOf = (key: string) => pageNo(q[`p_${key}`]);
  const sectionHref = (key: string) =>
    pageHref(base, { kind, day: r.anchor, q: find, ...Object.fromEntries(sections.filter((s) => s.key !== key && pageOf(s.key) > 1).map((s) => [`p_${s.key}`, pageOf(s.key)])) }, `p_${key}`);

  return (
    <>
      <PageHead title={d.title} sub={d.sub}
        action={<>
          <ButtonLink href={`/api/staff/reports/export?${query}&locale=${locale !== 'ar' ? 'en' : 'ar'}`} target="_blank" prefetch={false} variant="outline" size="sm" icon="download">{d.excel}</ButtonLink>
          <ButtonLink href={`${base}/print?${query}`} target="_blank" variant="outline" size="sm" icon="document">{d.pdf}</ButtonLink>
        </>} />

      <TabLinks tabs={REPORT_KINDS.map((k) => ({ href: at(k, r.anchor), label: d.kinds[k], active: k === kind }))} />

      <Card className="mt-5" label={d.reportOf[kind]} title={<bdi>{periodLabel(r, locale)}</bdi>}
        action={<div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <TextLink href={at(kind, r.prev)}>{d.prev[kind]}</TextLink>
          <TextLink href={at(kind, r.next)}>{d.next[kind]}</TextLink>
        </div>}>
        <form method="get" action={base} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="kind" value={kind} />
          <Field label={d.pick[kind]} className="w-full sm:w-64">
            {kind === 'monthly' ? <Input type="month" name="day" defaultValue={r.anchor.slice(0, 7)} required />
              : kind === 'yearly' ? <Input type="number" name="day" defaultValue={r.anchor.slice(0, 4)} maxLength={4} pattern="\d{4}" required />
                : <Input type="date" name="day" defaultValue={r.anchor} required />}
          </Field>
          <Button type="submit" variant="primary" icon="search">{d.show}</Button>
        </form>
      </Card>

      {r.missingRates.length > 0 && (
        <div className="mt-5"><Alert tone="warning" title={d.missingTitle}>{d.missing} <bdi dir="ltr">{r.missingRates.join(', ')}</bdi></Alert></div>
      )}

      <Frame cols={heads.length === 3 ? 3 : 4} className="mt-5">
        {heads.map((h, i) => (
          <Stat key={h.key} tone={i === 0 ? 'primary' : 'plain'} label={`${h.label} (${d.usd})`}
            value={<span dir="ltr" className="text-[28px] tabular-nums sm:text-[30px]">{money(h.usd)}</span>}
            sub={[h.note, currencyNote(h.amount, locale)].filter(Boolean).join(' · ') || undefined} />
        ))}
      </Frame>

      <SearchBox action={base} q={find} placeholder={d.search} clearLabel={sd.search.clear} keep={{ kind, day: r.anchor }} className="mt-5 rounded-xs bg-white p-5 sm:p-6" />

      <ReportSections sections={sections} empty={d.empty} paging={{ d: sd, pageOf, href: sectionHref }} search={{ q: find, none: sd.search.none }} />
    </>
  );
}
