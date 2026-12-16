import { redirect } from 'next/navigation';
import { searchQ } from '@/lib/search';
import { ShipmentList } from '@/modules/shipments/components';
import { shipmentBulkStageAction } from '@/modules/shipments/actions';
import { bulkText } from '@/modules/staff/bulk-i18n';
import { dict } from '@/modules/shipments/i18n';
import { shipmentsRepo } from '@/modules/shipments/repo';
import { SHIPMENT_STAGES } from '@/modules/shipments/stages';
import { stageLabels } from '@/modules/shipments/statuses';
import { entryDict } from '@/modules/staff-entry/i18n';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff, runsOps } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { ButtonLink, Card, LiveFilter, PageHead, SearchInput, Select, TabLinks } from '@/ui';

const PER_PAGE = 20;
const SOURCES = ['portal', 'staff'] as const;

export default async function StaffShipmentsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ stage?: string; q?: string; source?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale);
  const t = dict(locale);
  const names = await stageLabels(locale);
  const e = entryDict(locale);
  const source = SOURCES.find((x) => x === sp.source); // shipments of portal orders, or of orders FXL staff entered
  const stage = (SHIPMENT_STAGES as readonly string[]).includes(sp.stage ?? '') ? sp.stage : undefined;
  const q = searchQ(sp.q);
  const page = Math.max(1, Math.min(10_000, Number.parseInt(sp.page ?? '1', 10) || 1));
  const [{ rows, total }, counts] = await Promise.all([shipmentsRepo.staffList({ stage, q, source, page, perPage: PER_PAGE }), shipmentsRepo.stageCounts()]);
  const base = `/${locale}/staff/shipments`;
  const href = (p: Record<string, string | number | undefined>) =>
    `${base}?${new URLSearchParams(Object.entries({ stage, q, source, ...p }).filter(([k, v]) => v !== undefined && v !== '' && !(k === 'page' && String(v) === '1')).map(([k, v]) => [k, String(v)])).toString()}`;
  // a page past the end (the list shrank, or a typed number) goes to the last page
  if (!rows.length && total > 0 && page > 1) redirect(href({ page: Math.ceil(total / PER_PAGE) }));
  const b = bulkText(locale);
  const n = (k?: string) => counts.filter((c) => !k || c.stage === k).reduce((a, c) => a + c.n, 0);

  return (
    <>
      <PageHead title={t.staff.title} action={
        <div className="flex flex-wrap gap-2">
          {runsOps(me.role) && <ButtonLink href={`/${locale}/staff/clients/new`} variant="outline" icon="user">{e.addCustomer}</ButtonLink>}
          <ButtonLink href={`${base}/new`} variant="accent" icon="plus">{e.newShipment}</ButtonLink>
        </div>
      } />
      <div className="flex flex-col gap-5">
        <TabLinks tabs={[
          { href: href({ stage: undefined, page: undefined }), label: t.staff.all, active: !stage, count: n() },
          ...SHIPMENT_STAGES.map((k) => ({ href: href({ stage: k, page: undefined }), label: names[k], active: stage === k, count: n(k) })),
        ]} />
        <Card>
          <LiveFilter className="mb-5 flex flex-col gap-2 sm:flex-row" action={base}>
            {stage && <input type="hidden" name="stage" value={stage} />}
            <SearchInput q={q} placeholder={t.staff.search} clearLabel={staffDict(locale).search.clear} className="sm:flex-1" />
            <Select name="source" defaultValue={source ?? ''} aria-label={e.source} className="text-sm sm:w-48">
              <option value="">{e.sourceAll}</option>
              <option value="portal">{e.sourcePortal}</option>
              <option value="staff">{e.sourceStaff}</option>
            </Select>
          </LiveFilter>
          <ShipmentList rows={rows} locale={locale} base={base} staff
            kit={runsOps(me.role) ? { action: shipmentBulkStageAction, stages: SHIPMENT_STAGES.map((k) => ({ value: k, label: names[k] ?? k })), label: b.stage, placeholder: b.pickStage } : undefined}
            noMatch={q || source ? staffDict(locale).search.none : undefined} />
        </Card>
        {total > PER_PAGE && <Card pad={false}><Pager d={staffDict(locale)} page={page} total={total} size={PER_PAGE} href={(p) => href({ page: p })} /></Card>}
      </div>
    </>
  );
}
