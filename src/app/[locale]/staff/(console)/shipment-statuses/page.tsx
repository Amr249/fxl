import { PAGE_SIZE, pageHref, pageNo, pageSlice } from '@/lib/paging';
import { dict } from '@/modules/shipments/i18n';
import { SHIPMENT_STAGES } from '@/modules/shipments/stages';
import { StageNamesForm, StatusForm } from '@/modules/shipments/status-forms';
import { customStatuses, stageLabelRows, stageLabels } from '@/modules/shipments/statuses';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { SettingsTabs } from '@/modules/staff/settings-tabs';
import { Pager } from '@/modules/staff/ui';
import { Badge, Card, PageHead } from '@/ui';

export default async function StaffShipmentStatusesPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ page?: string }> }) {
  const { locale } = await params;
  await requireStaff(locale, ['admin']);
  const t = dict(locale).admin;
  const [ar, en] = [dict('ar').stages, dict('en').stages];
  const [saved, statuses, names] = await Promise.all([stageLabelRows(), customStatuses(), stageLabels(locale)]);
  const rows = SHIPMENT_STAGES.map((key) => {
    const r = saved.find((x) => x.key === key);
    return { key, ar: r?.labelAr || ar[key], en: r?.labelEn || en[key], builtAr: ar[key], builtEn: en[key] };
  });
  // the owner's own statuses in stage order, 20 a page (a short list read whole)
  const list = pageSlice(SHIPMENT_STAGES.flatMap((k) => statuses.filter((x) => x.stage === k)), pageNo((await searchParams).page));
  return (
    <>
      <PageHead title={staffDict(locale).nav.settings} />
      <SettingsTabs locale={locale} admin active="statuses" />
      <div className="flex max-w-4xl flex-col gap-5">
        <Card title={t.stagesTitle}>
          <p className="mb-4 text-sm text-body">{t.stagesSub}</p>
          <StageNamesForm t={t} locale={locale} rows={rows} />
        </Card>
        <Card title={t.customTitle}>
          <p className="mb-5 text-sm text-body">{t.customSub} {t.hideNote}</p>
          {statuses.length === 0 && <p className="mb-5 text-sm text-muted">{t.empty}</p>}
          <div className="flex flex-col gap-5">
            {list.rows.map((x) => (
              <div key={`${x.id}-${x.stage}-${x.sort}-${x.active}`} className="flex flex-col gap-3 rounded-xs bg-bg p-4">
                <div className="flex flex-wrap items-center gap-2 text-sm text-ink">
                  <span>{names[x.stage as keyof typeof names] ?? x.stage}</span>
                  <Badge tone={x.active ? 'success' : 'warning'}>{x.active ? t.active : t.hidden}</Badge>
                </div>
                <StatusForm t={t} locale={locale} stages={names} status={{ id: x.id, stage: x.stage, labelAr: x.labelAr, labelEn: x.labelEn, sort: x.sort, active: x.active }} />
              </div>
            ))}
            {list.total > PAGE_SIZE && <div className="-mx-5 sm:-mx-6"><Pager d={staffDict(locale)} page={list.page} total={list.total} size={PAGE_SIZE} href={pageHref(`/${locale}/staff/shipment-statuses`)} /></div>}
            <div className="flex flex-col gap-3 rounded-xs border border-line p-4">
              <span className="text-sm text-ink">{t.newStatus}</span>
              <StatusForm t={t} locale={locale} stages={names} />
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
