import Link from '@/ui/link';
import { fmtDate } from '@/lib/format';
import { ksaNoon } from '@/modules/crm/dates';
import { requireStaff } from '@/modules/staff/session';
import { put, tasksDict, taskTitle } from '@/modules/tasks/i18n';
import { readTaskQuery, TaskFilters, type TaskSearch } from '@/modules/tasks/query';
import { addDays, tasksRepo, taskToday } from '@/modules/tasks/repo';
import { qs, TasksNav } from '@/modules/tasks/ui';
import { Card, cx, Icon, PageHead } from '@/ui';

const PER_DAY = 3;

// The calendar: a month of due days (Saudi calendar days, weeks start on Sunday). A phone gets the same month as a list of days.
export default async function TaskCalendarPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<TaskSearch> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale);
  const d = tasksDict(locale);
  const base = `/${locale}/staff/tasks`;
  const today = taskToday();
  const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.m ?? '') && Number(sp.m!.slice(0, 4)) > 2000 && Number(sp.m!.slice(0, 4)) < 2100 ? sp.m! : today.slice(0, 7);
  const [y, mo] = m.split('-').map(Number);
  const first = `${m}-01`;
  const days = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const last = `${m}-${String(days).padStart(2, '0')}`;
  const month = (delta: number) => new Date(Date.UTC(y, mo - 1 + delta, 1)).toISOString().slice(0, 7);
  const q = await readTaskQuery(me, sp, { defaultWho: 'me' });
  const rows = await tasksRepo.calendar(me, { ...q.f, from: first, to: last });
  const byDay = new Map<string, typeof rows>();
  for (const r of rows) (byDay.get(r.dueOn) ?? byDay.set(r.dueOn, []).get(r.dueOn)!).push(r);
  const lead = new Date(`${first}T00:00:00Z`).getUTCDay(); // empty cells before the 1st
  const cells: (string | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => addDays(first, i))];
  while (cells.length % 7) cells.push(null);
  const keep = { who: q.raw.who, project: q.raw.project, priority: q.raw.priority, label: q.raw.label };
  const nav = (mm: string) => `${base}/calendar${qs({ ...keep, m: mm !== today.slice(0, 7) && mm })}`;
  const dayList = (day: string) => `${base}/list${qs({ ...keep, who: q.raw.who || 'me', from: day, to: day })}`;
  const title = new Intl.DateTimeFormat(locale !== 'ar' ? 'en-GB' : 'ar-u-nu-latn-ca-gregory', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${first}T00:00:00Z`));
  const chip = (r: (typeof rows)[number]) => (
    <Link key={r.id} href={`${base}/${r.id}`} title={taskTitle(d, r)}
      dir="auto" className={cx('block truncate rounded-xs px-1.5 py-0.5 text-xs hover:text-primary', r.status === 'done' ? 'bg-success-tint text-success line-through' : r.dueOn < today ? 'bg-danger-tint text-accent-text' : r.priority === 'urgent' || r.priority === 'high' ? 'bg-warning-tint text-warning' : 'bg-tint text-ink')}>
      {taskTitle(d, r)}
    </Link>
  );
  const arrow = 'grid size-10 place-items-center rounded-xs bg-bg text-ink hover:bg-tint hover:text-primary';

  return (
    <>
      <PageHead title={d.title} />
      <TasksNav d={d} locale={locale} me={me} active="calendar" />
      <Card pad={false}>
        <TaskFilters d={d} action={`${base}/calendar`} q={q} fields={['who', 'project', 'priority', 'label']} defaultWho="me" hidden={{ m: m !== today.slice(0, 7) ? m : '' }} />
        <div className="flex items-center justify-between gap-3 px-5 py-4 sm:px-6">
          <Link href={nav(month(-1))} aria-label={d.cal.prev} title={d.cal.prev} className={arrow}><Icon name="chevron-right" size={18} className="ltr:rotate-180" /></Link>
          <div className="flex flex-col items-center gap-1">
            <h2 className="text-lg text-ink">{title}</h2>
            {m !== today.slice(0, 7) && <Link href={nav(today.slice(0, 7))} className="text-xs text-primary hover:text-accent-text">{d.cal.thisMonth}</Link>}
          </div>
          <Link href={nav(month(1))} aria-label={d.cal.next} title={d.cal.next} className={arrow}><Icon name="chevron-left" size={18} className="ltr:rotate-180" /></Link>
        </div>
        {/* tablet and up: the month grid */}
        <div className="hidden border-t border-line md:block">
          <div className="grid grid-cols-7 border-b border-line text-xs text-muted">{d.cal.days.map((n) => <div key={n} className="px-2 py-2 text-center">{n}</div>)}</div>
          <div className="grid grid-cols-7">
            {cells.map((day, i) => {
              const list = day ? byDay.get(day) ?? [] : [];
              return (
                <div key={i} className={cx('flex min-h-28 min-w-0 flex-col gap-1 border-b border-line p-1.5 [&:not(:nth-child(7n))]:border-e', !day && 'bg-bg/50', day === today && 'bg-tint/50')}>
                  {day && <span className={cx('self-start rounded-xs px-1.5 text-xs tabular-nums', day === today ? 'bg-primary text-white' : 'text-muted')}>{Number(day.slice(8))}</span>}
                  {list.slice(0, PER_DAY).map(chip)}
                  {day && list.length > PER_DAY && <Link href={dayList(day)} className="px-1.5 text-xs text-primary hover:text-accent-text" aria-label={put(d.cal.tasksOn, { day: fmtDate(ksaNoon(day), locale) })}>{put(d.cal.more, { n: list.length - PER_DAY })}</Link>}
                </div>
              );
            })}
          </div>
        </div>
        {/* phones: the days that have tasks */}
        <ul className="flex flex-col border-t border-line md:hidden">
          {[...byDay.entries()].map(([day, list]) => (
            <li key={day} className={cx('flex flex-col gap-1.5 border-b border-line px-5 py-3 last:border-0', day === today && 'bg-tint/50')}>
              <span className="text-xs text-muted">{fmtDate(ksaNoon(day), locale)}{day === today && ` · ${d.today}`}</span>
              {list.slice(0, PER_DAY).map(chip)}
              {list.length > PER_DAY && <Link href={dayList(day)} className="text-xs text-primary">{put(d.cal.more, { n: list.length - PER_DAY })}</Link>}
            </li>
          ))}
          {!rows.length && <li className="px-5 py-8 text-center text-sm text-muted">{d.empty}</li>}
        </ul>
      </Card>
    </>
  );
}
