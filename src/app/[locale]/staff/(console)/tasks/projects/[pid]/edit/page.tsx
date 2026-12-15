import { notFound } from 'next/navigation';
import { requireStaff } from '@/modules/staff/session';
import { canEditProject } from '@/modules/tasks/access';
import { ProjectForm } from '@/modules/tasks/components';
import { tasksDict } from '@/modules/tasks/i18n';
import { tasksRepo } from '@/modules/tasks/repo';
import { UUID } from '@/modules/tasks/ui';
import { Card, PageHead } from '@/ui';

// Edit a project, its members and its status (archive): its owner or management.
export default async function EditProjectPage({ params }: { params: Promise<{ locale: string; pid: string }> }) {
  const { locale, pid } = await params;
  const me = await requireStaff(locale);
  if (!UUID.test(pid)) notFound();
  const p = await tasksRepo.project(pid);
  if (!p || !canEditProject(me, p)) notFound();
  const d = tasksDict(locale);
  const [active, members] = await Promise.all([tasksRepo.assignees(true), tasksRepo.members(pid)]);
  // a member whose account was disabled since stays in the list, so saving does not drop them silently
  const staff = [...active, ...members.filter((m) => !active.some((s) => s.id === m.id))];
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col">
      <PageHead title={d.proj.edit} back={{ href: `/${locale}/staff/tasks/projects/${p.id}`, label: p.name }} />
      <Card><ProjectForm d={d} locale={locale} staff={staff} me={me.id} canPickOwner={me.role === 'admin'} project={{ ...p, members: members.map((m) => m.id) }} /></Card>
    </div>
  );
}
