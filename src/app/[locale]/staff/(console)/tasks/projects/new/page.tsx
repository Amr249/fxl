import { assignmentStaff } from '@/modules/staff/assignment';
import { requireStaff } from '@/modules/staff/session';
import { ProjectForm } from '@/modules/tasks/components';
import { tasksDict } from '@/modules/tasks/i18n';
import { Card, PageHead } from '@/ui';

// A new project: every employee; only management chooses another owner.
export default async function NewProjectPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const me = await requireStaff(locale);
  const d = tasksDict(locale);
  const staff = await assignmentStaff();
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col">
      <PageHead title={d.proj.new} back={{ href: `/${locale}/staff/tasks/projects`, label: d.proj.title }} />
      <Card><ProjectForm d={d} locale={locale} staff={staff} me={me.id} canPickOwner={me.role === 'admin'} /></Card>
    </div>
  );
}
