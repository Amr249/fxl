import { notFound } from 'next/navigation';
import { requireStaff } from '@/modules/staff/session';
import { canEditTask, canSeeTask, isTasksAdmin } from '@/modules/tasks/access';
import { TaskForm } from '@/modules/tasks/components';
import { tasksDict } from '@/modules/tasks/i18n';
import { tasksRepo, taskToday } from '@/modules/tasks/repo';
import { UUID } from '@/modules/tasks/ui';
import { Card, PageHead } from '@/ui';

// Edit a manual task: its creator or management. Anyone else, and system tasks, see "not found".
export default async function EditTaskPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const me = await requireStaff(locale);
  if (!UUID.test(id)) notFound();
  const t = await tasksRepo.get(id);
  if (!t || !canSeeTask(me, t, false) || !canEditTask(me, t)) notFound();
  const d = tasksDict(locale);
  const [list, options, labels] = await Promise.all([tasksRepo.assignable(me, t.projectId), tasksRepo.projectOptions(me), tasksRepo.labels()]);
  // an assignee or a project no longer in the lists (disabled, archived, not mine) stays selectable, so a save does not move the task
  const assignable = list.some((s) => s.id === t.assigneeId) ? list : [{ id: t.assigneeId, name: t.assignee, role: '' }, ...list];
  const projects = !t.projectId || !t.project || options.some((p) => p.id === t.projectId) ? options : [{ id: t.projectId, name: t.project }, ...options];
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col">
      <PageHead title={d.editTask} back={{ href: `/${locale}/staff/tasks/${t.id}`, label: t.title }} />
      <Card>
        <TaskForm d={d} locale={locale} me={me.id} minDay={taskToday()} assignable={assignable} canAll={isTasksAdmin(me)} projects={projects} labels={labels}
          task={{ id: t.id, title: t.title, note: t.note, assigneeId: t.assigneeId, dueOn: t.dueOn, startOn: t.startOn, priority: t.priority, repeat: t.repeat, projectId: t.projectId, orderNo: t.orderNo, trackingNo: t.trackingNo, labelIds: t.labelIds ? t.labelIds.split(',') : [] }}
          customer={t.customerId && t.customer ? { id: t.customerId, name: t.customer } : null} />
      </Card>
    </div>
  );
}
