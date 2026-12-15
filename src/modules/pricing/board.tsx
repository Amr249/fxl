import Link from '@/ui/link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { fill } from '@/lib/i18n';
import { lastPage, PAGE_SIZE, pageHref, pageNo } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { Pager } from '@/modules/staff/ui';
import { Button, Card, EmptyState, Field, Frame, SearchInput, Select, Stat, Table, Tag } from '@/ui';
import { TripsBoard, type BoardRow } from './board-client';
import { deskName } from './lang';
import { fmtDay, fmtMoment, pricingDict, type PricingDict } from './i18n';
import { addDays, tripStatus } from './parse';
import { portLabel, portNames, type PriceLang } from './ports';
import { pricingRepo, pricingToday, type HistoryRow } from './repo';
import { TRIP_STATUSES, type TripFilterStatus } from './schema';

type Sp = { q?: string; dest?: string; load?: string; status?: string; page?: string };
const uniq = (list: string[]) => [...new Set(list.filter(Boolean))];

/**
 * The price board, shared by the admin page (always Arabic) and the price updater's desk (Arabic or Chinese):
 * summary tiles, filters as GET links, the trips table (add and edit open their own pages) with the Excel import, and the change history.
 * `base` is the page's own address; the caller has already checked who is asking.
 */
export async function PricingBoard({ lang, locale, base, sp }: { lang: PriceLang; locale: string; base: string; sp: Sp }) {
  const t = pricingDict(lang);
  const today = pricingToday();
  const [outline, history] = await Promise.all([pricingRepo.outline(), pricingRepo.history(PAGE_SIZE)]);
  const dests = uniq(outline.map((o) => o.destPort)), loads = uniq(outline.map((o) => o.loadPort));
  const dest = sp.dest && dests.includes(sp.dest) ? sp.dest : undefined;
  const load = sp.load && loads.includes(sp.load) ? sp.load : undefined;
  const status: TripFilterStatus = (TRIP_STATUSES as readonly string[]).includes(sp.status ?? '') ? (sp.status as TripFilterStatus) : 'all';
  // the trips table: 20 a page, the filters kept in the page links; a page past the end goes to the last page
  const page = pageNo(sp.page);
  const q = searchQ(sp.q);
  const [trips, total] = await Promise.all([pricingRepo.list({ q, dest, load, status }, today, { page, size: PAGE_SIZE }), pricingRepo.count({ q, dest, load, status }, today)]);
  const href = pageHref(base, { q, dest, load, status: status === 'all' ? undefined : status });
  if (!trips.length && total > 0 && page > 1) redirect(href(lastPage(total)));

  const live = outline.filter((o) => !o.hidden);
  const soonBy = addDays(today, 3);
  const available = live.filter((o) => o.departOn >= today);
  const last = history[0];
  const byName = (a: string, b: string) => a.localeCompare(b, lang === 'zh' ? 'zh-CN' : 'ar');
  const year = today.slice(0, 4);

  const rows: BoardRow[] = trips.map((r) => ({
    id: r.id, destPort: r.destPort, loadPort: r.loadPort, carrier: r.carrier, departOn: r.departOn, arriveOn: r.arriveOn,
    price20: r.price20, price20Cur: r.price20Cur as BoardRow['price20Cur'], price40: r.price40, price40Cur: r.price40Cur as BoardRow['price40Cur'],
    acdFee: r.acdFee, acdCur: r.acdCur as BoardRow['acdCur'], truckingFee: r.truckingFee, truckingCur: r.truckingCur as BoardRow['truckingCur'], portFee: r.portFee, portCur: r.portCur as BoardRow['portCur'],
    note: r.note, hidden: r.hidden, status: tripStatus(r, today),
    departLabel: fmtDay(r.departOn, lang, year), arriveLabel: fmtDay(r.arriveOn, lang, year), updatedLabel: fmtMoment(r.updatedAt, lang), updatedBy: r.updatedByName,
  }));
  const lists = {
    dests: uniq([...portNames('dest', lang), ...dests.map((d) => portLabel(d, lang))]),
    loads: uniq([...portNames('load', lang), ...loads.map((d) => portLabel(d, lang))]),
    carriers: uniq(outline.map((o) => o.carrier)).sort(),
  };
  const filtered = !!(q || dest || load || status !== 'all');

  return (
    <div className="flex flex-col gap-5">
      <Frame cols={4}>
        <Stat compact tone="primary" icon="ship" label={t.tiles.available} value={available.length} />
        <Stat compact tone={available.some((o) => o.departOn <= soonBy) ? 'accent' : 'plain'} icon="clock" label={t.tiles.soon} value={available.filter((o) => o.departOn <= soonBy).length} />
        <Stat compact icon="calendar" label={t.tiles.expired} value={live.length - available.length} />
        <div className="flex min-h-[120px] flex-col justify-between rounded-xs bg-bg p-4 text-ink">
          <p className="text-sm text-body">{t.tiles.last}</p>
          <p className="mt-3 text-xl leading-snug">{last ? fmtMoment(last.createdAt, lang) : t.tiles.never}</p>
          {last && <p className="mt-2 text-xs text-muted">{t.tiles.by}: {last.staffName ? deskName({ name: last.staffName, role: last.staffRole }, lang) : t.history.system}</p>}
        </div>
      </Frame>

      <form action={base} className="grid gap-3 rounded-xs bg-white p-5 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end sm:p-6">
        <SearchInput q={q} placeholder={t.filter.find} clearLabel={t.filter.clear} className="sm:col-span-full" />
        <Field label={t.filter.dest}>
          <Select name="dest" defaultValue={dest ?? ''}>
            <option value="">{t.filter.all}</option>
            {dests.map((d) => [d, portLabel(d, lang)] as const).sort((a, b) => byName(a[1], b[1])).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        </Field>
        <Field label={t.filter.load}>
          <Select name="load" defaultValue={load ?? ''}>
            <option value="">{t.filter.all}</option>
            {loads.map((d) => [d, portLabel(d, lang)] as const).sort((a, b) => byName(a[1], b[1])).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        </Field>
        <Field label={t.filter.status}>
          <Select name="status" defaultValue={status}>{TRIP_STATUSES.map((s) => <option key={s} value={s}>{t.status[s]}</option>)}</Select>
        </Field>
        <div className="flex gap-2">
          <Button icon="filter">{t.filter.apply}</Button>
          {filtered && <Link href={base} className="inline-flex h-12 items-center rounded-xs px-4 text-sm text-muted hover:bg-bg hover:text-primary">{t.filter.reset}</Link>}
        </div>
      </form>

      <TripsBoard lang={lang} locale={locale} base={base} rows={rows} total={total} lists={lists} today={today} filtered={filtered}
        footer={<Pager d={t} page={page} total={total} size={PAGE_SIZE} href={href} />} />

      <Card title={t.history.title} pad={false}>
        {history.length ? (
          <Table head={[t.history.when, t.history.who, t.history.what]}>
            {history.map((h) => (
              <tr key={h.id}>
                <td className="whitespace-nowrap text-muted">{fmtMoment(h.createdAt, lang)}</td>
                <td className="whitespace-nowrap text-ink">{h.staffName ? deskName({ name: h.staffName, role: h.staffRole }, lang) : t.history.system}</td>
                <td className="min-w-72"><Change h={h} t={t} lang={lang} /></td>
              </tr>
            ))}
          </Table>
        ) : <div className="p-5 pt-0 sm:p-6 sm:pt-0"><EmptyState title={t.history.empty} icon="document" /></div>}
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------- one history line
type TripLabel = { destPort?: string; loadPort?: string; carrier?: string; departOn?: string; price20?: string | null; price40?: string | null };
type Diff = { trip?: TripLabel; values?: Record<string, string | null>; changes?: Record<string, [string | null, string | null]>; mode?: string; added?: number; hidden?: number; trips?: TripLabel[] };
const FIELD: Record<string, keyof PricingDict['cols']> = {
  destPort: 'dest', loadPort: 'load', carrier: 'carrier', departOn: 'depart', arriveOn: 'arrive', price20: 'p20', price40: 'p40', acdFee: 'acd', truckingFee: 'trucking', portFee: 'portFee', note: 'note',
};

/** What changed, in words: the trip, then each field as old → new. The arrow follows the reading direction. */
function Change({ h, t, lang }: { h: HistoryRow; t: PricingDict; lang: PriceLang }) {
  const d = (h.diff ?? {}) as Diff;
  const arrow = lang === 'ar' ? '←' : '→';
  const kind = h.action.replace(/^price_trip\./, '') as 'create' | 'update' | 'hide' | 'show' | 'delete' | 'import';
  const value = (k: string, v: string | null | undefined): ReactNode => {
    if (v == null || v === '') return <span className="text-muted">{t.history.none}</span>;
    if (k === 'destPort' || k === 'loadPort') return portLabel(v, lang);
    if (k === 'departOn' || k === 'arriveOn') return fmtDay(v, lang);
    const m = /^(\d+(?:\.\d+)?) ([A-Z]{3})$/.exec(v);
    return <bdi dir="ltr">{m ? `${Number(m[1]).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${m[2]}` : v}</bdi>;
  };
  const name = (x: TripLabel | undefined): ReactNode => x && (
    <span className="text-ink">{portLabel(x.loadPort, lang)} {arrow} {portLabel(x.destPort, lang)} · <bdi dir="ltr">{x.carrier}</bdi> · {fmtDay(x.departOn, lang)}</span>
  );
  const prices = (v: Record<string, string | null> | TripLabel | undefined): ReactNode => v && (
    <span className="text-xs text-body">20GP {value('price20', v.price20)} · 40HQ {value('price40', v.price40)}</span>
  );
  const tone = kind === 'delete' ? 'bg-danger-tint text-accent-text' : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <Tag className={tone}>{t.history[kind] ?? h.action}</Tag>
        {kind === 'import'
          ? <span className="text-ink">{d.mode === 'replace' ? t.history.modeReplace : t.history.modeAdd}: {fill(t.history.imported, { added: d.added ?? 0 })}{d.hidden ? ` ${fill(t.history.importedHidden, { hidden: d.hidden })}` : ''}</span>
          : name(d.trip)}
      </div>
      {(kind === 'create' || kind === 'delete') && prices(d.values)}
      {kind === 'update' && d.changes && (
        <ul className="flex flex-col gap-0.5 text-xs text-body">
          {Object.entries(d.changes).map(([k, [from, to]]) => (
            <li key={k}><span className="text-muted">{FIELD[k] ? t.cols[FIELD[k]] : k}:</span> <bdi>{value(k, from)}</bdi> {arrow} <bdi className="text-ink">{value(k, to)}</bdi></li>
          ))}
        </ul>
      )}
      {kind === 'import' && d.trips && (
        <ul className="flex flex-col gap-0.5 text-xs text-body">
          {d.trips.slice(0, 8).map((x, i) => <li key={i}>{name(x)} · {prices(x)}</li>)}
          {d.trips.length > 8 && <li className="text-muted">+{d.trips.length - 8}</li>}
        </ul>
      )}
    </div>
  );
}
