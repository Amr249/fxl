import { notFound } from 'next/navigation';
import { ActionForm } from '@/ui/toast';
import { fill } from '@/lib/i18n';
import { cityName, fmtDate } from '@/lib/format';
import { PAGE_SIZE, pageHref, pageNo, pageSlice } from '@/lib/paging';
import { searchQ, searchRows } from '@/lib/search';
import { containerLinkAction, containerUnlinkAction } from '@/modules/containers/actions';
import { ContainerDeleteForm, ContainerForm, ContainerStatusForm } from '@/modules/containers/components';
import { containersDict } from '@/modules/containers/i18n';
import { containersRepo } from '@/modules/containers/repo';
import { capacityOf, hasDeparted, spaceLeft } from '@/modules/containers/rules';
import { ContainerBadges, fmtDay, LoadingList, loadTotals } from '@/modules/containers/ui';
import { StageBadge } from '@/modules/shipments/components';
import { stageLabels } from '@/modules/shipments/statuses';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff, runsOps } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Button, ButtonLink, Badge, Card, EmptyState, Frame, InfoGrid, PageHead, SearchBox, Stat, Timeline } from '@/ui';

export default async function StaffContainerPage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ edit?: string; q?: string; lq?: string; page?: string }> }) {
  const { locale, id } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale, ['ops', 'finance']);
  const write = runsOps(me.role); // the accountant views only: no edit, link, status or delete
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const c = await containersRepo.get(id);
  if (!c) notFound();
  const d = containersDict(locale);
  const stages = await stageLabels(locale);
  const editing = write && sp.edit === '1';
  const q = searchQ(sp.q); // the shipments that can be added
  const lq = searchQ(sp.lq); // the loading list
  const sd = staffDict(locale);
  const [rows, candidates, events, ports] = await Promise.all([
    containersRepo.linked(id), write ? containersRepo.candidates(q) : [], containersRepo.events(id), editing ? containersRepo.ports() : [],
  ]);
  const base = `/${locale}/staff/containers/${id}`;
  // the loading list is searched and paged in memory: its totals, volume shares and fill bar need every row anyway
  const shown = pageSlice(searchRows(rows, lq, (r) => [r.customer, r.accountCode, r.trackingNo, r.containerTracking, r.orderNo]), pageNo(sp.page));
  const edit = editing ? '1' : undefined;
  const totals = loadTotals(rows, c.type);
  const left = spaceLeft(c.type, totals.cbm ?? 0);
  const unmeasured = rows.filter((r) => r.cbm == null).length;
  const n2 = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 2 });
  const cbm = (v: number) => <><bdi dir="ltr">{n2(v)}</bdi> <span className="text-lg">{d.cbm}</span></>;
  const text = (v: string | null) => (v ? <bdi dir="ltr">{v}</bdi> : null);
  const hidden = (shipmentId: number) => (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="containerId" value={id} />
      <input type="hidden" name="shipmentId" value={shipmentId} />
    </>
  );

  return (
    <>
      <PageHead back={{ href: `/${locale}/staff/containers`, label: d.title }} title={c.number} action={<ContainerBadges d={d} locale={locale} c={c} />} />
      <Frame cols={3} className="mb-5">
        <Stat compact icon="container" value={cbm(totals.capacity)} label={d.capacity} />
        <Stat compact icon="package" value={cbm(totals.cbm ?? 0)} label={d.loaded} sub={unmeasured ? fill(d.unmeasured, { n: unmeasured }) : undefined} />
        <Stat compact tone={left < 0 ? 'accent' : 'primary'} icon="warehouse" value={cbm(Math.abs(left))} label={left < 0 ? d.over : d.left} />
      </Frame>
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
          <Card title={d.info} action={write && !editing && <ButtonLink href={`${base}?edit=1`} variant="outline" size="sm" icon={false}>{d.edit}</ButtonLink>}>
            {editing ? <ContainerForm d={d} locale={locale} ports={ports} container={c} cancelHref={base} /> : (
              <>
                <InfoGrid cols={3} items={[
                  { label: d.type, value: <>{d.types[c.type] ?? c.type} · <bdi dir="ltr">{capacityOf(c.type)}</bdi> {d.cbm}</> },
                  { label: d.carrier, value: text(c.carrier) },
                  { label: d.voyage, value: text(c.voyage) },
                  { label: d.loadingPort, value: c.loadingPortId ? cityName({ nameAr: c.loadingAr, nameEn: c.loadingEn }, locale) : null },
                  { label: d.arrivalPort, value: c.arrivalPortId ? cityName({ nameAr: c.arrivalAr, nameEn: c.arrivalEn }, locale) : null },
                  { label: d.prepDeadline, value: c.prepDeadlineOn ? fmtDay(c.prepDeadlineOn, locale) : null },
                  { label: d.departure, value: c.departureOn ? fmtDay(c.departureOn, locale) : null },
                  { label: d.eta, value: c.etaOn ? fmtDay(c.etaOn, locale) : null },
                  { label: d.createdBy, value: c.creator },
                ]} />
                {c.note && <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-body">{c.note}</p>}
              </>
            )}
          </Card>

          <Card title={d.loadingList}>
            {rows.length > 0 && <SearchBox action={base} name="lq" q={lq} placeholder={d.searchLoad} clearLabel={sd.search.clear} keep={{ q, edit }} className="mb-4" />}
            {rows.length && !shown.total ? <EmptyState title={sd.search.none} icon="search" /> : rows.length ? (
              <LoadingList d={d} locale={locale} rows={rows} type={c.type} show={shown.rows}
                footer={shown.total > PAGE_SIZE && <div className="-mx-5 sm:-mx-6"><Pager d={sd} page={shown.page} total={shown.total} size={PAGE_SIZE} href={pageHref(base, { q, lq, edit })} /></div>}
                action={write ? (r) => (
                <ActionForm action={containerUnlinkAction}>
                  {hidden(r.id)}
                  <Button variant="danger" size="sm" icon={false}>{d.remove}</Button>
                </ActionForm>
              ) : undefined} />
            ) : <EmptyState title={d.noShipments} icon="container" />}
          </Card>

          {write && <Card title={d.addShipment}>
            <SearchBox action={base} q={q} placeholder={d.searchShipment} clearLabel={sd.search.clear} keep={{ lq, edit }} className="mb-4" />
            {candidates.length ? (
              <ul className="flex flex-col">
                {candidates.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3 last:border-0">
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-[15px] text-ink">{s.customer}</span>
                      <span className="text-xs text-muted"><bdi dir="ltr">{s.trackingNo}</bdi> · <bdi dir="ltr">{s.orderNo}</bdi></span>
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="text-sm text-body">{s.cbm == null ? <span className="text-muted">{d.noCbm}</span> : <><bdi dir="ltr">{n2(Number(s.cbm))}</bdi> {d.cbm}</>}</span>
                      {s.cbm != null && Number(s.cbm) > left && <Badge tone="accent">{d.tooBig}</Badge>}
                      <StageBadge stage={s.stage} locale={locale} />
                      <ActionForm action={containerLinkAction}>
                        {hidden(s.id)}
                        <Button variant="outline" size="sm" icon="plus">{d.add}</Button>
                      </ActionForm>
                    </span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted">{d.noCandidates}</p>}
          </Card>}
        </div>

        <aside className="flex flex-col gap-5">
          <Card title={d.dataFile}>
            <p className="mb-4 text-sm text-muted">{d.dataFileSub}</p>
            <div className="flex flex-wrap gap-2">
              <ButtonLink href={`${base}/print`} target="_blank" variant="primary" size="sm" icon="document">{d.openFile}</ButtonLink>
              <ButtonLink href={`/api/staff/containers/${id}/export?locale=${locale}`} target="_blank" variant="outline" size="sm" icon="download">{d.excel}</ButtonLink>
            </div>
          </Card>
          {write && <Card title={d.update}>
            <ContainerStatusForm key={`${c.status}-${events.length}`} d={d} locale={locale} containerId={id} status={c.status} stages={stages} />
          </Card>}
          <Card title={d.history}>
            {events.length ? (
              <Timeline items={events.map((e, i) => ({
                title: stages[e.stage] ?? e.stage,
                meta: [fmtDate(e.createdAt, locale, true), e.by, fill(d.moved, { s: e.shipmentsMoved, c: e.customersNotified }), e.etaOn ? `${d.eta}: ${fmtDay(e.etaOn, locale)}` : null].filter(Boolean).join(' · '),
                note: e.note ?? undefined,
                current: i === 0,
              }))} />
            ) : <p className="text-sm text-muted">{d.noHistory}</p>}
          </Card>
          {write && !hasDeparted(c.status) && <ContainerDeleteForm d={d} locale={locale} containerId={id} />}
        </aside>
      </div>
    </>
  );
}
