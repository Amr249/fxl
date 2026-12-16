import Link from '@/ui/link';
import { redirect } from 'next/navigation';
import { cityName } from '@/lib/format';
import { lastPage, PAGE_SIZE, pageHref, pageNo } from '@/lib/paging';
import { containersDict } from '@/modules/containers/i18n';
import { containersRepo, containerToday } from '@/modules/containers/repo';
import { CONTAINER_FILTERS, type ContainerFilter } from '@/modules/containers/rules';
import { ContainerBadges, fmtDay, SpaceLeft } from '@/modules/containers/ui';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff, runsOps } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { searchQ } from '@/lib/search';
import { Badge, ButtonLink, Card, EmptyState, Frame, Icon, LiveFilter, PageHead, SearchInput, Select, Stat, Table } from '@/ui';
import { Bulk, InlineSelect, RowActions, RowCheck, SelectAll } from '@/ui/table-kit';
import { containerBulkAction } from '@/modules/containers/actions';
import { CONTAINER_STAGES, isLate } from '@/modules/containers/rules';
import { stageLabels } from '@/modules/shipments/statuses';
import { bulkText } from '@/modules/staff/bulk-i18n';

const SIZE = PAGE_SIZE;

export default async function StaffContainersPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale, ['ops', 'finance']); // the accountant views only
  const d = containersDict(locale);
  const filter: ContainerFilter = CONTAINER_FILTERS.find((f) => f === sp.status) ?? 'all';
  const q = searchQ(sp.q);
  const sd = staffDict(locale);
  const page = pageNo(sp.page);
  const [{ rows, total }, space] = await Promise.all([containersRepo.list({ filter, q, page, size: SIZE }), containersRepo.space()]);
  const base = `/${locale}/staff/containers`;
  const href = pageHref(base, { status: filter !== 'all' && filter, q });
  if (!rows.length && total > 0 && page > 1) redirect(href(lastPage(total, SIZE)));
  // operations and management move and delete containers; the accountant only views
  const ops = runsOps(me.role);
  const b = bulkText(locale);
  const stages = await stageLabels(locale);
  const today = containerToday();
  const stageOptions = CONTAINER_STAGES.map((x) => ({ value: x, label: stages[x] ?? x }));

  type Row = (typeof rows)[number];
  const number = (r: Row) => <Link href={`${base}/${r.id}`} className="text-ink hover:text-primary"><bdi dir="ltr">{r.number}</bdi></Link>;
  const route = (r: Row) => (r.loadingPortId || r.arrivalPortId ? (
    <span className="inline-flex items-center gap-1.5 text-body">
      <span>{cityName({ nameAr: r.loadingAr, nameEn: r.loadingEn }, locale)}</span>
      <Icon name="arrow-right" size={14} className="text-muted" />
      <span>{cityName({ nameAr: r.arrivalAr, nameEn: r.arrivalEn }, locale)}</span>
    </span>
  ) : <span className="text-muted">—</span>);

  return (
    <>
      <PageHead title={d.title} action={runsOps(me.role) && <ButtonLink href={`${base}/new`} variant="accent" icon="plus">{d.newContainer}</ButtonLink>} />
      <Frame cols={3} className="mb-5">
        <Stat compact icon="container" value={<bdi dir="ltr">{space.open}</bdi>} label={d.openContainers} href={`${base}?status=china`} />
        <Stat compact icon="package" value={<bdi dir="ltr">{space.withSpace}</bdi>} label={d.withSpace} href={`${base}?status=space`} />
        <Stat compact tone="primary" icon="warehouse" value={<><bdi dir="ltr">{space.left.toLocaleString('en-US', { maximumFractionDigits: 2 })}</bdi> <span className="text-lg">{d.cbm}</span></>} label={d.leftTotal} />
      </Frame>
      <Card pad={false}>
        <LiveFilter action={base} className="flex flex-col gap-3 border-b border-line p-5 sm:flex-row sm:items-center sm:p-6">
          <SearchInput q={q} placeholder={d.search} clearLabel={sd.search.clear} className="sm:max-w-md sm:flex-1" />
          <Select name="status" defaultValue={filter === 'all' ? '' : filter} aria-label={d.status} className="sm:w-52">
            {CONTAINER_FILTERS.map((f) => <option key={f} value={f === 'all' ? '' : f}>{d.filters[f]}</option>)}
          </Select>
        </LiveFilter>

        {rows.length ? (
          <>
            {/* phones: cards */}
            <ul className="flex flex-col md:hidden">
              {rows.map((r) => (
                <li key={r.id} className="flex flex-col gap-2 border-b border-line px-5 py-4 last:border-0">
                  <span className="flex flex-wrap items-center justify-between gap-2 text-[15px]">{number(r)}<ContainerBadges d={d} locale={locale} c={r} /></span>
                  <span className="text-xs text-muted">{d.types[r.type] ?? r.type}{r.carrier && <> · <bdi>{r.carrier}</bdi></>} · {d.shipments}: <bdi dir="ltr">{r.shipments}</bdi></span>
                  <span className="text-sm">{route(r)}</span>
                  <span className="flex flex-col gap-1"><span className="text-xs text-muted">{d.left}</span><SpaceLeft d={d} type={r.type} loadedCbm={r.loadedCbm} unmeasured={r.unmeasured} /></span>
                  <span className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-body">
                    <span>{d.prepDeadline}: {fmtDay(r.prepDeadlineOn, locale)}</span>
                    <span>{d.eta}: {fmtDay(r.etaOn, locale)}</span>
                  </span>
                </li>
              ))}
            </ul>
            <div className="hidden md:block">
            <Bulk ids={ops ? rows.map((r) => r.id) : []} locale={locale} actions={[
              { key: 'stage', label: b.stage, action: containerBulkAction, field: { name: 'stage', placeholder: b.pickStage, options: stageOptions } },
              { key: 'delete', label: b.del, icon: 'trash', action: containerBulkAction, extra: { cmd: 'delete' }, danger: true, confirm: b.confirmDelete },
            ]}>
            <Table head={[...(ops ? [<SelectAll key="all" />] : []), d.number, d.left, d.route, d.prepDeadline, d.eta, d.shipments, d.status, '']}>
              {rows.map((r) => (
                <tr key={r.id}>
                  {ops && <td className="w-10"><RowCheck id={r.id} label={r.number} /></td>}
                  <td className="whitespace-nowrap">{number(r)}<span className="block text-xs text-muted">{d.types[r.type] ?? r.type}{r.carrier && <> · <bdi>{r.carrier}</bdi></>}</span></td>
                  <td><SpaceLeft d={d} type={r.type} loadedCbm={r.loadedCbm} unmeasured={r.unmeasured} /></td>
                  <td>{route(r)}</td>
                  <td className="whitespace-nowrap">{fmtDay(r.prepDeadlineOn, locale)}</td>
                  <td className="whitespace-nowrap">{fmtDay(r.etaOn, locale)}</td>
                  <td><bdi dir="ltr">{r.shipments}</bdi></td>
                  <td>
                    {ops ? (
                      <span className="flex flex-wrap items-center gap-2">
                        <InlineSelect action={containerBulkAction} id={r.id} name="stage" value={r.status} locale={locale} label={d.stage}
                          options={stageOptions.some((o) => o.value === r.status) ? stageOptions : [{ value: r.status, label: stages[r.status] ?? r.status }, ...stageOptions]} />
                        {isLate(r, today) && <Badge tone="accent">{d.late}</Badge>}
                      </span>
                    ) : <ContainerBadges d={d} locale={locale} c={r} />}
                  </td>
                  <td className="w-24"><RowActions locale={locale} view={`${base}/${r.id}`}
                    del={ops ? { action: containerBulkAction, id: r.id, extra: { cmd: 'delete' }, confirm: d.delete + '?' } : undefined} /></td>
                </tr>
              ))}
            </Table>
            </Bulk>
            </div>
            <Pager d={sd} page={page} total={total} size={SIZE} href={href} />
          </>
        ) : <div className="p-5 sm:p-6">{q ? <EmptyState title={sd.search.none} icon="search" /> : <EmptyState title={d.empty} icon="container" />}</div>}
      </Card>
    </>
  );
}
