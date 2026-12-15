import { StagesForm } from '@/modules/crm/components';
import { crmDict, STAGES } from '@/modules/crm/i18n';
import { stageRows } from '@/modules/crm/stages';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { SettingsTabs } from '@/modules/staff/settings-tabs';
import { Card, PageHead } from '@/ui';

export default async function StaffStagesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requireStaff(locale, ['admin']);
  const d = crmDict(locale);
  const [ar, en] = [crmDict('ar').stages, crmDict('en').stages];
  const saved = await stageRows();
  const rows = STAGES.map((key) => {
    const r = saved.find((x) => x.key === key);
    return { key, ar: r?.labelAr ?? ar[key], en: r?.labelEn ?? en[key], builtAr: ar[key], builtEn: en[key] };
  });
  return (
    <>
      <PageHead title={staffDict(locale).nav.settings} />
      <SettingsTabs locale={locale} admin active="stages" />
      <Card className="max-w-3xl">
        <StagesForm d={d} locale={locale} rows={rows} />
      </Card>
    </>
  );
}
