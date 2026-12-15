import { canOpenCustomer } from '@/modules/crm/access';
import { requireStaff } from '@/modules/staff/session';
import { isTasksAdmin } from '@/modules/tasks/access';
import { TaskForm } from '@/modules/tasks/components';
import { tasksDict } from '@/modules/tasks/i18n';
import { tasksRepo, taskToday } from '@/modules/tasks/repo';
import { UUID } from '@/modules/tasks/ui';
import { Card, PageHead } from '@/ui';

// A new task. Every employee creates tasks for themself; the list of other people only holds those they may assign to.
export default async function NewTaskPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ customer?: string; project?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale);
  const d = tasksDict(locale);
  // the customer comes from the customer file only (?customer=<id>), and only one this employee may open
  const found = UUID.test(sp.customer ?? '') ? await tasksRepo.customer(sp.customer!) : null;
  const customer = found && canOpenCustomer(me, found.ownerId) ? { id: found.id, name: found.name } : null;
  const [projects, labels] = await Promise.all([tasksRepo.projectOptions(me), tasksRepo.labels()]);
  // a project from the address only if this employee may put tasks in it
  const project = projects.find((p) => p.id === sp.project) ?? null;
  const assignable = await tasksRepo.assignable(me, project?.id);
  const base = `/${locale}/staff`;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col">
      <PageHead title={d.newTask} back={customer ? { href: `${base}/customers/${customer.id}`, label: customer.name } : project ? { href: `${base}/tasks/projects/${project.id}`, label: project.name } : { href: `${base}/tasks`, label: d.title }} />
      <Card>
        <TaskForm d={d} locale={locale} me={me.id} minDay={taskToday()} customer={customer} assignable={assignable} canAll={isTasksAdmin(me)} projects={projects} labels={labels} projectId={project?.id} />
      </Card>
    </div>
  );
}
