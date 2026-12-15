import { notFound, redirect } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { PAGE_SIZE, pageHref, pageNo, pageSlice } from '@/lib/paging';
import { searchQ, searchRows } from '@/lib/search';
import { aiConfigured } from '@/modules/ai-score/client/openrouter';
import { AiReviewForm } from '@/modules/performance/forms';
import { perfDict } from '@/modules/performance/i18n';
import { lastMonths, monthLabel } from '@/modules/performance/period';
import { employeeReview, reviewRepo } from '@/modules/performance/review';
import { Delta, metricLabel, MetricValue } from '@/modules/performance/review-ui';
import { canSeeTeam } from '@/modules/performance/service';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Badge, Card, EmptyState, LiveFilter, PageHead, SearchBox, Select, Table } from '@/ui';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Evaluation of one employee: a month against the one before it, the six-month trend, the colleagues and the AI analysis. */
export default async function StaffEmployeePerformancePage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ month?: string; q?: string; page?: string }> }) {
  const { locale, id } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale, ['support']);
  const admin = me.role === 'admin';
  const base = `/${locale}/staff/performance`;
  if (!canSeeTeam(me)) redirect(base);
  const who = UUID.test(id) ? await reviewRepo.employee(id) : null;
  if (!who) notFound();
  // Management opens anyone; the sales manager only the sales employees (the same people as the team tab).
  if (!admin && who.role !== 'support') redirect(base);

  const d = perfDict(locale);
  const e = d.emp;
  const months = lastMonths(12);
  const month = months.includes(sp.month ?? '') ? sp.month! : months[0];
  const [r, ai] = await Promise.all([employeeReview(who, month), admin ? reviewRepo.aiReview(who.id, month) : null]);
  const canAnalyse = admin && (aiConfigured() || process.env.NODE_ENV !== 'production');
  const label = (ym: string) => monthLabel(ym, locale);
  // the colleagues table is one computed row per employee: paged in memory, opening on the page this employee is on
  // a search by name narrows the rows; ranks and the average row stay those of the whole team
  const q = searchQ(sp.q);
  const sd = staffDict(locale);
  const mine = Math.max(0, r.colleagues.findIndex((u) => u.id === who.id));
  const shown = pageSlice(searchRows(r.colleagues, q, (u) => [u.name]), sp.page || q ? pageNo(sp.page) : Math.floor(mine / PAGE_SIZE) + 1);
  const keepMonth = month !== months[0] && month;
  const now = [
    { label: e.tasksOverdue, value: r.now.tasksOverdue },
    ...(r.now.customers === undefined ? [] : [{ label: e.customers, value: r.now.customers }, { label: e.followUpsOverdue, value: r.now.followUpsOverdue ?? 0 }]),
  ];
  const points = (title: string, items: string[]) => items.length > 0 && (
    <div>
      <p className="mb-1.5 text-xs text-muted">{title}</p>
      <ul className="flex list-disc flex-col gap-1.5 ps-5 text-sm leading-relaxed text-body">{items.map((x, i) => <li key={i} dir="auto">{x}</li>)}</ul>
    </div>
  );

  return (
    <>
      <PageHead
        back={{ href: who.role === 'ops' ? `${base}?tab=ops` : who.role === 'support' ? `${base}?tab=team` : base, label: e.back }}
        title={who.name}
        sub={(
          <span className="flex flex-wrap items-center gap-3">
            <span>{e.roles[who.role] ?? who.role}</span>
            <Badge tone={who.status === 'active' ? 'success' : 'muted'}>{who.status === 'active' ? e.active : e.disabled}</Badge>
            {who.role === 'support' && <span>{d.rate}: <bdi dir="ltr" className="text-ink">{Number(who.commissionRate)}%</bdi></span>}
          </span>
        )}
      />
      <div className="flex flex-col gap-5">
        <Card pad={false}>
          <LiveFilter action={`${base}/${who.id}`} className="flex flex-wrap items-end gap-3 border-b border-line p-5 sm:p-6">
            <label className="flex min-w-0 flex-1 flex-col gap-2 sm:w-56 sm:flex-none">
              <span className="text-xs text-muted">{d.month}</span>
              <Select name="month" defaultValue={month === months[0] ? '' : month}>
                {months.map((m) => <option key={m} value={m === months[0] ? '' : m}>{label(m)}</option>)}
              </Select>
            </label>
            <p className="ms-auto text-sm text-muted">{e.rank}: <bdi dir="ltr" className="text-ink">{r.rank} / {r.colleagues.length}</bdi></p>
          </LiveFilter>
          <Table head={[e.indicator, label(r.month), label(r.previousMonth), e.change]}>
            {r.keys.map((k) => (
              <tr key={k}>
                <td className="text-ink">{metricLabel(d, k)}</td>
                <td className="text-ink"><MetricValue m={r.cur} k={k} /></td>
                <td><MetricValue m={r.prev} k={k} /></td>
                <td><Delta d={d} k={k} cur={r.cur} prev={r.prev} /></td>
              </tr>
            ))}
          </Table>
        </Card>

        <Card title={e.now}>
          <div className="grid grid-cols-2 gap-[5px] sm:grid-cols-3">
            {now.map((x) => (
              <div key={x.label} className="flex min-h-[96px] flex-col justify-between gap-3 rounded-xs bg-bg p-4">
                <p className="text-xs text-body">{x.label}</p>
                <p className="text-[30px] leading-none text-ink tabular-nums">{x.value}</p>
              </div>
            ))}
          </div>
        </Card>

        <Card title={e.trend} pad={false}>
          <Table head={[d.month, ...r.main.map((k) => metricLabel(d, k))]}>
            {r.trend.map((t) => (
              <tr key={t.month} className={t.month === r.month ? 'text-ink' : undefined}>
                <td className="whitespace-nowrap">{label(t.month)}</td>
                {r.main.map((k) => <td key={k}><MetricValue m={t.m} k={k} /></td>)}
              </tr>
            ))}
          </Table>
        </Card>

        <Card title={`${e.compare} · ${label(r.month)}`} pad={false}>
          <SearchBox action={`${base}/${who.id}`} q={q} placeholder={d.searchPh.employee} clearLabel={sd.search.clear} keep={{ month: keepMonth }} />
          {!shown.total ? <div className="p-5 sm:p-6"><EmptyState title={sd.search.none} icon="search" /></div> : <Table head={[e.rank, d.employee, ...r.main.map((k) => metricLabel(d, k))]}>
            {shown.rows.map((u) => (
              <tr key={u.id} className={u.id === who.id ? 'bg-tint text-ink' : undefined}>
                <td className="tabular-nums">{u.rank}</td>
                <td className="whitespace-nowrap">{u.name}</td>
                {r.main.map((k) => <td key={k}><MetricValue m={u.m} k={k} /></td>)}
              </tr>
            ))}
            <tr className="bg-bg/60 text-ink">
              <td />
              <td>{e.average}</td>
              {r.main.map((k) => <td key={k}><MetricValue m={r.average} k={k} /></td>)}
            </tr>
          </Table>}
          <Pager d={sd} page={shown.page} total={shown.total} size={PAGE_SIZE} href={pageHref(`${base}/${who.id}`, { month: keepMonth, q })} />
        </Card>

        {admin && (canAnalyse || ai) && (
          <Card title={d.ai.title} action={<Badge tone="warning">{d.ai.note}</Badge>}>
            <div className="flex flex-col gap-4">
              {ai && (
                <>
                  <p className="text-[15px] leading-relaxed text-ink" dir="auto">{ai.result.summary}</p>
                  {points(d.ai.strengths, ai.result.strengths)}
                  {points(d.ai.weaknesses, ai.result.weaknesses)}
                  {points(d.ai.suggestions, ai.result.suggestions)}
                  <p className="text-xs text-muted">{d.ai.generatedAt}: {fmtDate(ai.createdAt, locale, true)}</p>
                </>
              )}
              {canAnalyse && <AiReviewForm locale={locale} staffId={who.id} month={month} again={!!ai} />}
            </div>
          </Card>
        )}
      </div>
    </>
  );
}
