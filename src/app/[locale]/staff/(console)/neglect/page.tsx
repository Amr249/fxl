import Link from '@/ui/link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { fmtDate } from '@/lib/format';
import { fill } from '@/lib/i18n';
import { lastPage, PAGE_SIZE, pageHref, pageNo, pageSlice } from '@/lib/paging';
import { searchQ, searchRows } from '@/lib/search';
import { adminDict } from '@/modules/admin/i18n';
import {
  customersWithoutFollowUp, employeeFollowUp, IDLE_DAYS, overdueFollowUps, overdueTasks, unassignedCustomers, UNASSIGNED_DAYS,
  WEAK_CONTACTED_PCT, WEAK_OVERDUE_FOLLOW_UPS, type NeglectedCustomer,
} from '@/modules/admin/neglect';
import { SendSummaryButton } from '@/modules/admin/neglect-ui';
import { ksaNoon } from '@/modules/crm/dates';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { tasksDict, taskTitle } from '@/modules/tasks/i18n';
import { Badge, Card, EmptyState, Frame, PageHead, SearchBox, Stat, Table } from '@/ui';

// Five paged lists on one page, each with its own address parameter; a link keeps the other lists' pages.
const KEYS = ['ep', 'page', 'up', 'fp', 'tp'] as const; // employees, no follow-up, unassigned, overdue follow-ups, overdue tasks
type Key = (typeof KEYS)[number];

/** Management only: customers nobody is following, overdue follow-ups and tasks per employee, weak follow-up. */
export default async function StaffNeglectPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Partial<Record<Key | 'q', string>>> }) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale, []); // no role listed: only admin passes
  const d = adminDict(locale).neglect;
  const dg = adminDict(locale).digest;
  const td = tasksDict(locale);
  const sd = staffDict(locale);
  const roles = sd.roles as Record<string, string>;
  const at = Object.fromEntries(KEYS.map((k) => [k, pageNo(sp[k])])) as Record<Key, number>;
  const off = (k: Key) => (at[k] - 1) * PAGE_SIZE;
  // one search box for the five lists: customer (name, company, account code, phone), employee, task title
  const q = searchQ(sp.q);
  const [idle, unassigned, followUps, tasks, everyone] = await Promise.all([
    customersWithoutFollowUp(PAGE_SIZE, off('page'), q), unassignedCustomers(PAGE_SIZE, off('up'), q), overdueFollowUps(PAGE_SIZE, off('fp'), q), overdueTasks(PAGE_SIZE, off('tp'), q), employeeFollowUp(),
  ]);
  // the four numbers at the top always count everything, searched or not
  const whole = q
    ? await Promise.all([customersWithoutFollowUp(1), unassignedCustomers(1), overdueFollowUps(1), overdueTasks(1)]).then((l) => l.map((x) => x.total))
    : [idle.total, unassigned.total, followUps.total, tasks.total];
  const employees = searchRows(everyone, q, (e) => [e.name]);
  const base = `/${locale}/staff/neglect`;
  const hrefOf = (k: Key) => pageHref(base, { q, ...Object.fromEntries(KEYS.filter((o) => o !== k && at[o] > 1).map((o) => [o, at[o]])) }, k);
  // a page past the end (the list shrank, or a typed number) goes to the last page
  for (const [k, l] of [['page', idle], ['up', unassigned], ['fp', followUps], ['tp', tasks]] as const) {
    if (!l.rows.length && l.total > 0 && at[k] > 1) redirect(hrefOf(k)(lastPage(l.total)));
  }
  const staffPage = pageSlice(employees, at.ep); // a small computed list: one row per employee
  const pager = (k: Key, total: number, page = at[k]) => <Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={hrefOf(k)} />;
  const weak = everyone.filter((e) => e.weak).length;
  const nothing = (title: string, icon: 'check' | 'user' = 'check') => (q ? <EmptyState title={sd.search.none} icon="search" /> : <EmptyState title={title} icon={icon} />);
  const days = (n: number | null) => (n === null ? '—' : fill(d.days, { n }));
  const customer = (c: { id: string; fullName: string; companyName: string | null }) => (
    <td>
      <Link href={`/${locale}/staff/customers/${c.id}`} className="text-ink hover:text-primary">{c.fullName}</Link>
      {c.companyName && <span className="block text-xs text-muted">{c.companyName}</span>}
    </td>
  );
  const customerTable = (rows: NeglectedCustomer[], total: number, withOwner: boolean, k: Key): ReactNode => (!rows.length ? nothing(d.emptyCustomers) : (
    <>
      <Table head={[d.customer, ...(withOwner ? [d.owner] : []), d.lastContact, d.followUp]}>
        {rows.map((c) => (
          <tr key={c.id}>
            {customer(c)}
            {withOwner && <td className="text-body">{c.owner ?? '—'}</td>}
            <td className="whitespace-nowrap text-accent-text tabular-nums">{days(c.days)}</td>
            <td className="whitespace-nowrap text-body">{fmtDate(c.followUpAt, locale)}</td>
          </tr>
        ))}
      </Table>
      {pager(k, total)}
    </>
  ));

  return (
    <>
      <PageHead title={d.title} sub={fill(d.sub, { days: IDLE_DAYS })} action={<SendSummaryButton locale={locale} label={dg.send} busy={dg.sending} />} />
      <div className="flex flex-col gap-6">
      <Frame cols={4}>
        <Stat compact value={whole[0]} label={d.noFollowUp} tone={whole[0] ? 'accent' : 'plain'} icon="user" />
        <Stat compact value={whole[1]} label={d.unassigned} icon="user" href={`/${locale}/staff/customers?view=unassigned`} />
        <Stat compact value={whole[2]} label={d.overdueFollowUps} icon="calendar" href={`/${locale}/staff/customers?view=due`} />
        <Stat compact value={whole[3]} label={d.overdueTasks} sub={d.overdueTasksSub} icon="clock" href={`/${locale}/staff/tasks?tab=all&status=overdue`} />
      </Frame>

      <SearchBox action={base} q={q} placeholder={adminDict(locale).searchPh.neglect} clearLabel={sd.search.clear} className="rounded-xs bg-white p-5 sm:p-6" />

      <Card pad={false} title={d.employees} action={weak ? <Badge tone="accent">{d.weakEmployees}: {weak}</Badge> : undefined}>
        {!employees.length ? nothing(d.emptyEmployees, 'user') : (
          <>
            <Table head={[d.employee, d.owned, fill(d.contacted, { days: IDLE_DAYS }), d.pct, d.overdueFollowUps, d.overdueTasks, d.oldest, '']}>
              {staffPage.rows.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap">
                    {e.owned ? <Link href={`/${locale}/staff/customers?owner=${e.id}`} className="text-ink hover:text-primary">{e.name}</Link> : <span className="text-ink">{e.name}</span>}
                    <span className="block text-xs text-muted">{roles[e.role] ?? e.role}</span>
                  </td>
                  <td className="tabular-nums">{e.owned}</td>
                  <td className="tabular-nums">{e.contacted}</td>
                  <td className="tabular-nums">{e.contactedPct === null ? '—' : <bdi dir="ltr">{e.contactedPct}%</bdi>}</td>
                  <td className="tabular-nums">{e.overdueFollowUps}</td>
                  <td className="tabular-nums">{e.overdueTasks}</td>
                  <td className="whitespace-nowrap tabular-nums">{days(e.oldestDays)}</td>
                  <td>{e.owned ? <Badge tone={e.weak ? 'accent' : 'success'}>{e.weak ? d.weak : d.ok}</Badge> : null}</td>
                </tr>
              ))}
            </Table>
            <p className="border-t border-line px-4 py-3 text-xs text-muted">{fill(d.weakRule, { pct: WEAK_CONTACTED_PCT, days: IDLE_DAYS, n: WEAK_OVERDUE_FOLLOW_UPS })}</p>
            {pager('ep', staffPage.total, staffPage.page)}
          </>
        )}
      </Card>

      <Card pad={false} title={d.noFollowUp} label={fill(d.noFollowUpSub, { days: IDLE_DAYS })}>{customerTable(idle.rows, idle.total, true, 'page')}</Card>
      <Card pad={false} title={d.unassigned} label={fill(d.unassignedSub, { days: UNASSIGNED_DAYS })}>{customerTable(unassigned.rows, unassigned.total, false, 'up')}</Card>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card pad={false} title={d.overdueFollowUps}>
          {!followUps.rows.length ? nothing(d.emptyFollowUps) : (
            <>
              <Table head={[d.employee, d.customer, d.followUp]}>
                {followUps.rows.map((c) => (
                  <tr key={c.id}>
                    <td className="whitespace-nowrap text-body">{c.owner ?? '—'}</td>
                    {customer(c)}
                    <td className="whitespace-nowrap text-accent-text">{fmtDate(c.followUpAt, locale)}</td>
                  </tr>
                ))}
              </Table>
              {pager('fp', followUps.total)}
            </>
          )}
        </Card>
        <Card pad={false} title={d.overdueTasks} label={d.overdueTasksSub}>
          {!tasks.rows.length ? nothing(d.emptyTasks) : (
            <>
              <Table head={[d.employee, d.task, d.due]}>
                {tasks.rows.map((t) => (
                  <tr key={t.id}>
                    <td className="whitespace-nowrap text-body">{t.assignee}</td>
                    <td>
                      <Link href={`/${locale}/staff/tasks/${t.id}`} className="text-ink hover:text-primary">{taskTitle(td, t)}</Link>
                      {t.customerId && t.customer && <Link href={`/${locale}/staff/customers/${t.customerId}`} className="block text-xs text-muted hover:text-primary">{t.customer}</Link>}
                    </td>
                    <td className="whitespace-nowrap text-accent-text">{fmtDate(ksaNoon(t.dueOn), locale)}</td>
                  </tr>
                ))}
              </Table>
              {pager('tp', tasks.total)}
            </>
          )}
        </Card>
      </div>
      </div>
    </>
  );
}
