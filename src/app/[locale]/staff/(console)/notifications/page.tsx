import { redirect } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { matches, searchQ } from '@/lib/search';
import { loadNotifyCtx } from '@/modules/notify/overrides';
import { BELL_EVENTS } from '@/modules/notify/staff-bell';
import { describeStaff } from '@/modules/notify/templates';
import { staffInbox } from '@/modules/notify/staff-inbox';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { staffNotificationsReadAction } from '@/modules/tasks/actions';
import { put, tasksDict, taskTitle } from '@/modules/tasks/i18n';
import { PAGE_SIZE, pageOf, qs } from '@/modules/tasks/ui';
import { Button, Card, cx, EmptyState, Icon, PageHead, SearchBox, type IconName } from '@/ui';
import { ActionForm } from '@/ui/toast';

// The staff bell: notifications inside the console only (nothing is emailed). Opening one marks it read and goes to its page.
export default async function StaffNotificationsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale);
  const d = tasksDict(locale);
  const B = d.bell;
  const page = pageOf(sp.page);
  const head: Record<string, { title: string; icon: IconName }> = {
    'task.assigned': { title: B.assigned, icon: 'check' }, 'task.comment': { title: B.comment, icon: 'chat' },
    'task.due_tomorrow': { title: B.dueTomorrow, icon: 'clock' }, 'task.overdue': { title: B.overdue, icon: 'warning' },
  };
  const ctx = await loadNotifyCtx(); // the owner's stage and status names
  const kinds = [...Object.entries(head).map(([k, h]) => [k, h.title]), ...BELL_EVENTS.map((k) => [k, describeStaff(k, {}, locale).title])];
  // the search looks through all of the employee's notifications: task title, customer, who wrote it, and the kind's name
  const q = searchQ(sp.q);
  const f = { q, types: q ? kinds.filter(([, title]) => matches(q, title)).map(([k]) => k) : [] };
  const sd = staffDict(locale);
  const [rows, counts, total] = await Promise.all([staffInbox.list(me.id, PAGE_SIZE, (page - 1) * PAGE_SIZE, f), staffInbox.counts(me.id), q ? staffInbox.count(me.id, f) : null]);
  const all = total ?? counts.all;
  const base = `/${locale}/staff/notifications`;
  const href = (p: number) => `${base}${qs({ q, page: p > 1 && p })}`;
  if (!rows.length && all > 0 && page > 1) redirect(href(Math.ceil(all / PAGE_SIZE)));
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col">
      <PageHead title={B.title} action={counts.unread > 0 && (
        <ActionForm action={staffNotificationsReadAction}><input type="hidden" name="locale" value={locale} /><Button variant="outline" size="sm" icon="check">{B.markAll}</Button></ActionForm>
      )} />
      <Card pad={false}>
        {(counts.all > 0 || q) && <SearchBox action={base} q={q} placeholder={d.find.bell} clearLabel={sd.search.clear} />}
        {rows.length ? (
          <>
            <ul className="flex flex-col">
              {rows.map((n) => {
                const ev = head[n.type] ? null : describeStaff(n.type, n.payload, locale, ctx);
                const h = ev ?? head[n.type];
                const unread = !n.readAt;
                const by = typeof (n.payload as { by?: unknown } | null)?.by === 'string' ? (n.payload as { by: string }).by : '';
                const sub = n.type === 'task.assigned' && by ? put(B.assignedBy, { by }) : n.type === 'task.comment' && by ? put(B.commentBy, { by }) : n.dueOn ? `${d.due}: ${fmtDate(`${n.dueOn}T12:00:00+03:00`, locale)}` : '';
                return (
                  <li key={n.id} className="border-b border-line last:border-0">
                    {/* a plain <a> (no prefetch): opening it marks the notification as read */}
                    <a href={`/${locale}/staff/notifications/${n.id}`} className={cx('group flex items-start gap-4 px-4 py-4 transition-colors focus-visible:outline-2 focus-visible:outline-primary sm:px-5', unread ? 'bg-tint/60 hover:bg-tint' : 'hover:bg-bg')}>
                      <span className={cx('grid size-10 shrink-0 place-items-center rounded-xs', unread ? 'bg-primary text-white' : 'bg-bg text-primary')}><Icon name={h.icon} size={20} /></span>
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-[15px] text-ink">{h.title}</span>
                          {unread && <span className="inline-flex items-center gap-1.5 rounded-full bg-danger-tint px-2 py-0.5 text-xs text-accent-text"><span className="size-1.5 rounded-full bg-current" />{B.unread}</span>}
                        </span>
                        <span className="break-words text-sm leading-relaxed text-body">{ev ? ev.parts.map((x, i) => (typeof x === 'string' ? x : <bdi key={i} dir="ltr">{x.c}</bdi>)) : n.kind ? taskTitle(d, { kind: n.kind, title: n.title ?? '', customer: n.customer }) : B.taskGone}{sub && <span className="text-muted"> · {sub}</span>}</span>
                        <span className="text-xs text-muted">{fmtDate(n.createdAt, locale, true)}</span>
                      </span>
                      <Icon name="arrow-up-right" size={18} className="mt-1 shrink-0 text-muted group-hover:text-primary" />
                    </a>
                  </li>
                );
              })}
            </ul>
            <Pager d={sd} page={page} total={all} size={PAGE_SIZE} href={href} />
          </>
        ) : <div className="p-5 sm:p-6"><EmptyState title={q ? sd.search.none : B.empty} icon={q ? 'search' : 'bell'} /></div>}
      </Card>
    </div>
  );
}
