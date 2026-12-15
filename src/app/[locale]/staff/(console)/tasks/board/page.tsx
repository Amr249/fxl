import { fmtDate } from '@/lib/format';
import { ksaNoon } from '@/modules/crm/dates';
import { requireStaff } from '@/modules/staff/session';
import { canToggleTask } from '@/modules/tasks/access';
import { TaskBoard, type BoardCard } from '@/modules/tasks/components';
import { tasksDict, taskTitle } from '@/modules/tasks/i18n';
import { readTaskQuery, TaskFilters, type TaskSearch } from '@/modules/tasks/query';
import { tasksRepo, taskToday } from '@/modules/tasks/repo';
import { TasksNav } from '@/modules/tasks/ui';
import { ButtonLink, Card, PageHead } from '@/ui';

// The board: a column per status. Mine by default; the filters show a project, a person, or everything I may see.
export default async function TaskBoardPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<TaskSearch> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale);
  const d = tasksDict(locale);
  const base = `/${locale}/staff/tasks`;
  const q = await readTaskQuery(me, sp, { defaultWho: 'me' });
  const { rows, totals } = await tasksRepo.board(me, { ...q.f, status: undefined, open: false, late: false });
  const today = taskToday();
  const cards: BoardCard[] = rows.map((r) => ({
    id: r.id, title: taskTitle(d, r), status: r.status, due: fmtDate(ksaNoon(r.dueOn), locale), late: r.status !== 'done' && r.dueOn < today, today: r.status !== 'done' && r.dueOn === today,
    assignee: r.assignee, priority: r.priority, priorityLabel: d.priorities[r.priority] ?? r.priority, project: r.project,
    labels: r.labelIds ? r.labelIds.split(',').map((id) => q.labels.find((l) => l.id === id)).filter((l) => !!l).map((l) => ({ name: l.name, color: l.color })) : [],
    check: r.checkTotal ? `${r.checkDone}/${r.checkTotal}` : null, canMove: canToggleTask(me, r), lockDone: r.kind === 'follow_up',
  }));
  return (
    <>
      <PageHead title={d.title} action={<ButtonLink href={`${base}/new${q.raw.project && q.raw.project !== 'none' ? `?project=${q.raw.project}` : ''}`} variant="accent" icon="plus">{d.newTask}</ButtonLink>} />
      <TasksNav d={d} locale={locale} me={me} active="board" />
      <Card pad={false} className="mb-4">
        <TaskFilters d={d} action={`${base}/board`} q={q} fields={['q', 'who', 'project', 'priority', 'label']} defaultWho="me" />
      </Card>
      <TaskBoard d={d} locale={locale} cards={cards} totals={totals} />
    </>
  );
}
