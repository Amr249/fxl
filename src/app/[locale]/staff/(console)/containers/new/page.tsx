import { ContainerForm } from '@/modules/containers/components';
import { containersDict } from '@/modules/containers/i18n';
import { containersRepo } from '@/modules/containers/repo';
import { requireStaff } from '@/modules/staff/session';
import { Card, PageHead } from '@/ui';

export default async function NewContainerPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requireStaff(locale, ['ops']);
  const d = containersDict(locale);
  const ports = await containersRepo.ports();
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col">
      <PageHead title={d.newContainer} back={{ href: `/${locale}/staff/containers`, label: d.title }} />
      <Card>
        <ContainerForm d={d} locale={locale} ports={ports} />
      </Card>
    </div>
  );
}
