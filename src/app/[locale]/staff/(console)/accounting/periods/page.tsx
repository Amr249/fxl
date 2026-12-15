import { fmtDate } from '@/lib/format';
import { pageHref, pageNo, pageSlice, PAGE_SIZE } from '@/lib/paging';
import { PeriodButton } from '@/modules/accounting/forms';
import { dict } from '@/modules/accounting/i18n';
import { accountingRepo } from '@/modules/accounting/repo';
import { monthEnd } from '@/modules/accounting/shared';
import { ksaDay } from '@/modules/finance/fx';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Badge, Card, EmptyState, Money, PageHead, Table } from '@/ui';

export default async function PeriodsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const st = await requireStaff(locale, ['finance']);
  const t = dict(locale);
  const { activity, closed } = await accountingRepo.periods();
  const today = ksaDay();
  const months = [...new Set([...activity.map((a) => a.month), ...closed.map((c) => c.month)])].sort().reverse();
  const pg = pageSlice(months, pageNo(sp.page));

  return (
    <>
      <PageHead label={t.label} title={t.periods.title} sub={t.periods.sub} />
      <Card pad={!months.length}>
        {months.length ? (
          <Table head={[t.periods.month, t.periods.entries, t.periods.movement, t.col.status, '']}>
            {pg.rows.map((m) => {
              const a = activity.find((x) => x.month === m);
              const c = closed.find((x) => x.month === m);
              const over = monthEnd(m) <= today;
              return (
                <tr key={m}>
                  <td><bdi dir="ltr" className="text-ink">{m}</bdi>{m === today.slice(0, 7) && <span className="ms-2 text-xs text-muted">{t.periods.current}</span>}</td>
                  <td><span dir="ltr" className="tabular-nums">{a?.entries ?? 0}</span></td>
                  <td><Money amount={a?.debit ?? 0} currency="USD" /></td>
                  <td>
                    {c ? <Badge tone="deep">{t.periods.closed}</Badge> : <Badge tone="primary">{t.periods.open}</Badge>}
                    {c && <p className="mt-1 text-xs text-muted">{t.periods.closedBy} {c.staffName ?? '—'} · {fmtDate(c.closedAt, locale)}</p>}
                  </td>
                  <td>
                    {c ? (st.role === 'admin' ? <PeriodButton locale={locale} month={m} op="reopen" /> : null) : over ? <PeriodButton locale={locale} month={m} op="close" /> : null}
                  </td>
                </tr>
              );
            })}
          </Table>
        ) : <EmptyState icon="calendar" title={t.periods.empty} />}
        <Pager d={staffDict(locale)} page={pg.page} total={pg.total} size={PAGE_SIZE} href={pageHref(`/${locale}/staff/accounting/periods`)} />
      </Card>
    </>
  );
}
