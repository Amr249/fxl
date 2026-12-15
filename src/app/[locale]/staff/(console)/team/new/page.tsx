import { AddStaffForm } from '@/modules/staff/components';
import { dict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Card, PageHead } from '@/ui';

export default async function StaffTeamNewPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requireStaff(locale, ['admin']);
  const d = dict(locale);
  return (
    <>
      <PageHead title={d.team.add} sub={d.team.addSub} back={{ href: `/${locale}/staff/team`, label: d.team.title }} />
      <Card className="max-w-2xl">
        <AddStaffForm d={d} locale={locale} />
      </Card>
    </>
  );
}
