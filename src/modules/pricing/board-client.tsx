'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent, type ReactNode } from 'react';
import { fill } from '@/lib/i18n';
import { CURRENCIES } from '@/modules/orders/schema';
import { Alert, Badge, cx, EmptyState, Icon, Money, type BadgeTone } from '@/ui';
import Link from '@/ui/link';
import { ActionForm, toast } from '@/ui/toast';
import { importTripsAction, tripCommandAction } from './actions';
import { fmtDay, pricingDict, type PricingDict } from './i18n';
import { IMPORT_MAX, mapRows, MONEY_FIELDS, readXlsx, transitDays, tripFromForm, type MappedRow, type Problem, type TripInput, type TripStatus } from './parse';
import { portLabel, type PriceLang } from './ports';

/** A saved trip as the board shows it. Dates and times are formatted on the server, so both sides render the same text. */
export type BoardRow = TripInput & { id: string; hidden: boolean; status: TripStatus; departLabel: string; arriveLabel: string; updatedLabel: string; updatedBy: string | null };
export type BoardLists = { dests: string[]; loads: string[]; carriers: string[] };
type Ctx = { lang: PriceLang; locale: string; t: PricingDict };

const TONE: Record<TripStatus, BadgeTone> = { available: 'success', expired: 'muted', hidden: 'warning' };
const field = 'h-9 min-w-0 rounded-xs border border-transparent bg-bg px-2 text-sm text-ink placeholder:text-muted focus:border-primary focus:bg-white focus:outline-none aria-[invalid=true]:border-accent-text aria-[invalid=true]:bg-danger-tint';
const btn = 'inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-xs px-3 text-sm transition-colors disabled:pointer-events-none disabled:opacity-50';
const btnTone = { primary: 'bg-primary text-white hover:bg-primary-deep', accent: 'bg-accent text-white hover:bg-accent-text', plain: 'bg-bg text-ink hover:bg-tint hover:text-primary', danger: 'bg-bg text-accent-text hover:bg-danger-tint' };
const td = 'px-2.5 py-2 align-middle';
/** The import preview's table head: the sheet's columns. */
function Head({ t, lead, tail }: { t: PricingDict; lead?: string[]; tail: string[] }) {
  const c = t.cols;
  return (
    <thead>
      <tr className="border-b border-line text-xs text-muted">
        {[...(lead ?? []), c.dest, c.load, c.carrier, c.depart, c.arrive, c.transit, c.p20, c.p40, c.acd, c.trucking, c.portFee, ...tail].map((h, i) => <th key={i} className="px-2.5 py-3 text-start font-normal whitespace-nowrap">{h}</th>)}
      </tr>
    </thead>
  );
}

/** The eleven sheet columns of a trip, read only. */
function TripView({ v, lang, t, departLabel, arriveLabel }: { v: TripInput; lang: PriceLang; t: PricingDict; departLabel: string; arriveLabel: string }) {
  const days = transitDays(v.departOn, v.arriveOn);
  const money = (amount: string | null, cur: string) => (amount == null ? <span className="text-muted">—</span> : <Money amount={amount} currency={cur} />);
  return (
    <>
      <td className={cx(td, 'whitespace-nowrap text-ink')}>{portLabel(v.destPort, lang)}</td>
      <td className={cx(td, 'whitespace-nowrap text-ink')}>{portLabel(v.loadPort, lang)}</td>
      <td className={td}><bdi dir="ltr" className="whitespace-nowrap text-ink">{v.carrier || '—'}</bdi>{v.note && <span className="block max-w-40 truncate text-xs text-muted" title={v.note}>{v.note}</span>}</td>
      <td className={cx(td, 'whitespace-nowrap')}>{departLabel}</td>
      <td className={cx(td, 'whitespace-nowrap')}>{arriveLabel}</td>
      <td className={cx(td, 'whitespace-nowrap text-muted')}>{days == null ? '—' : fill(t.days, { n: days })}</td>
      <td className={cx(td, 'text-ink')}>{money(v.price20, v.price20Cur)}</td>
      <td className={cx(td, 'text-ink')}>{money(v.price40, v.price40Cur)}</td>
      <td className={td}>{money(v.acdFee, v.acdCur)}</td>
      <td className={td}>{money(v.truckingFee, v.truckingCur)}</td>
      <td className={td}>{money(v.portFee, v.portCur)}</td>
    </>
  );
}

/** The same eleven columns as inputs. They belong to the <form id={form}> that the caller puts in its own cell. */
function TripCells({ form, v, lang, t, bad }: { form: string; v: TripInput; lang: PriceLang; t: PricingDict; bad?: string | null }) {
  const c = t.cols;
  const inv = (...f: Problem[]) => (bad && (f as string[]).includes(bad) ? true : undefined);
  return (
    <>
      <td className={td}><input form={form} name="destPort" defaultValue={v.destPort ? portLabel(v.destPort, lang) : ''} list="pl-dest" aria-label={c.dest} placeholder={c.dest} aria-invalid={inv('dest')} className={cx(field, 'w-28')} required /></td>
      <td className={td}><input form={form} name="loadPort" defaultValue={v.loadPort ? portLabel(v.loadPort, lang) : ''} list="pl-load" aria-label={c.load} placeholder={c.load} aria-invalid={inv('load')} className={cx(field, 'w-28')} required /></td>
      <td className={td}>
        <input form={form} name="carrier" defaultValue={v.carrier} list="pl-carrier" dir="ltr" aria-label={c.carrier} placeholder={c.carrier} aria-invalid={inv('carrier')} className={cx(field, 'w-24 text-start uppercase placeholder:normal-case')} required />
        <input form={form} name="note" defaultValue={v.note ?? ''} maxLength={500} aria-label={c.note} placeholder={c.note} className={cx(field, 'mt-1 block h-7 w-24 text-xs')} />
      </td>
      <td className={td}><input form={form} name="departOn" type="date" lang="en" defaultValue={v.departOn} aria-label={c.depart} aria-invalid={inv('depart')} className={cx(field, 'w-[136px]')} required /></td>
      <td className={td}><input form={form} name="arriveOn" type="date" lang="en" defaultValue={v.arriveOn ?? ''} aria-label={c.arrive} aria-invalid={inv('arrive', 'arriveBefore')} className={cx(field, 'w-[136px]')} /></td>
      <td className={cx(td, 'text-muted')}>—</td>
      {MONEY_FIELDS.map(([f, cur], i) => (
        <td key={f} className={td}>
          <span dir="ltr" className="flex gap-1">
            <input form={form} name={f} defaultValue={v[f] == null ? '' : String(Number(v[f]))} inputMode="decimal" autoComplete="off" aria-label={[c.p20, c.p40, c.acd, c.trucking, c.portFee][i]} placeholder={t.amount}
              aria-invalid={inv(f, ...(i < 2 ? ['price' as const] : []))} className={cx(field, 'w-20')} />
            <select form={form} name={cur} defaultValue={v[cur]} aria-label={t.currency} className={cx(field, 'w-[62px] px-1')}>{CURRENCIES.map((x) => <option key={x} value={x}>{x}</option>)}</select>
          </span>
        </td>
      ))}
    </>
  );
}

// ---------------------------------------------------------------- the trips table
function Row({ row, ctx, base }: { row: BoardRow; ctx: Ctx; base: string }) {
  const { t, lang, locale } = ctx;
  const router = useRouter();
  const href = `${base}/${row.id}`;
  const days = transitDays(row.departOn, row.arriveOn);
  const money = (amount: string | null, cur: string) => (amount == null ? <span className="text-muted">—</span> : <Money amount={amount} currency={cur} />);
  const fees = ([[t.short.acd, row.acdFee, row.acdCur], [t.short.trucking, row.truckingFee, row.truckingCur], [t.short.port, row.portFee, row.portCur]] as const).filter(([, a]) => a != null);
  const cell = 'px-3 py-3.5 first:ps-5 last:pe-5 align-middle';
  const dim = row.status !== 'available' && 'opacity-55';
  return (
    <tr className="cursor-pointer hover:bg-bg/60" onClick={(e) => { if (!(e.target as HTMLElement).closest('a,button,form')) router.push(href); }}>
      <td className={cx(cell, dim, 'min-w-44')}>
        <Link href={href} className="block text-[15px] text-ink hover:text-primary">{portLabel(row.loadPort, lang)} {lang === 'ar' ? '←' : '→'} {portLabel(row.destPort, lang)}</Link>
        <bdi dir="ltr" className="text-xs text-muted">{row.carrier}</bdi>
        {row.note && <span className="block max-w-52 truncate text-xs text-muted" title={row.note}>{row.note}</span>}
      </td>
      <td className={cx(cell, dim, 'whitespace-nowrap')}><span className="block text-ink">{row.departLabel}</span><span className="text-xs text-muted">{t.short.arrive}: {row.arriveLabel}{days != null && <span className="block">{fill(t.days, { n: days })}</span>}</span></td>
      <td className={cx(cell, dim, 'whitespace-nowrap text-ink')}>{([['20GP', row.price20, row.price20Cur], ['40HQ', row.price40, row.price40Cur]] as const).map(([size, a, c]) => <span key={size} className="flex items-baseline gap-2"><span className="w-9 shrink-0 text-xs text-muted">{size}</span>{money(a, c)}</span>)}</td>
      <td className={cx(cell, dim, 'whitespace-nowrap text-xs')}>{fees.length ? fees.map(([label, a, c]) => <span key={label} className="block">{label}: {money(a, c)}</span>) : <span className="text-muted">—</span>}</td>
      <td className={cell}><Badge tone={TONE[row.status]}>{t.status[row.status]}</Badge></td>
      <td className={cell}>
        <div className="flex gap-1">
          <Link href={href} className={cx(btn, btnTone.primary)}>{t.edit}</Link>
          <Link href={`${base}/new?from=${row.id}`} className={cx(btn, btnTone.plain)}>{t.duplicate}</Link>
          <ActionForm action={tripCommandAction}>
            <input type="hidden" name="locale" value={locale} /><input type="hidden" name="lang" value={lang} /><input type="hidden" name="id" value={row.id} /><input type="hidden" name="cmd" value={row.hidden ? 'show' : 'hide'} />
            <button className={cx(btn, btnTone.plain)}>{row.hidden ? t.show : t.hide}</button>
          </ActionForm>
        </div>
      </td>
    </tr>
  );
}

function Datalists({ lists }: { lists: BoardLists }) {
  return (
    <>
      <datalist id="pl-dest">{lists.dests.map((x) => <option key={x} value={x} />)}</datalist>
      <datalist id="pl-load">{lists.loads.map((x) => <option key={x} value={x} />)}</datalist>
      <datalist id="pl-carrier">{lists.carriers.map((x) => <option key={x} value={x} />)}</datalist>
    </>
  );
}

/** The trips table, its add button (opens the step-by-step page) and the Excel import. */
export function TripsBoard({ lang, locale, base, rows, total, lists, today, filtered, footer }: { lang: PriceLang; locale: string; base: string; rows: BoardRow[]; total?: number; lists: BoardLists; today: string; filtered: boolean; footer?: ReactNode }) {
  const t = pricingDict(lang);
  const ctx: Ctx = { lang, locale, t };
  const [importing, setImporting] = useState(false);
  const c = t.cols;
  return (
    <section className="min-w-0 rounded-xs bg-white">
      <Datalists lists={lists} />
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 sm:px-6 sm:pt-6">
        <h2 className="text-xl text-ink">{t.trips} <span className="text-base text-muted">({total ?? rows.length})</span></h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setImporting((v) => !v)} aria-expanded={importing} className={cx(btn, 'h-10 px-4', btnTone.plain)}><Icon name={importing ? 'close' : 'upload'} size={16} />{importing ? t.import.close : t.import.open}</button>
          <Link href={`${base}/new`} className={cx(btn, 'h-10 px-4', btnTone.accent)}><Icon name="plus" size={16} />{t.add}</Link>
        </div>
      </div>
      {importing && <ImportPanel ctx={ctx} today={today} onClose={() => setImporting(false)} />}
      {rows.length ? (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-start text-sm text-body">
            <thead><tr className="border-b border-line text-xs text-muted">{[t.wizard.steps[0][0], c.depart, t.wizard.steps[2][0], t.fees, c.status, ''].map((h, i) => <th key={i} className="px-3 py-3 first:ps-5 last:pe-5 text-start font-normal whitespace-nowrap">{h}</th>)}</tr></thead>
            <tbody className="[&>tr]:border-b [&>tr]:border-line [&>tr:last-child]:border-0">{rows.map((r) => <Row key={r.id} row={r} ctx={ctx} base={base} />)}</tbody>
          </table>
        </div>
      ) : <div className="p-5 sm:p-6"><EmptyState title={t.empty} sub={filtered ? undefined : t.emptySub} icon="container" /></div>}
      {footer}
    </section>
  );
}

// ---------------------------------------------------------------- Excel import
type Preview = MappedRow & { fixed?: boolean };

/** File → rows read in the browser → preview of exactly what will be saved → add or replace → publish. */
function ImportPanel({ ctx, today, onClose }: { ctx: Ctx; today: string; onClose: () => void }) {
  const { t, lang, locale } = ctx;
  const m = t.import;
  const [rows, setRows] = useState<Preview[] | null>(null);
  const [note, setNote] = useState<{ error?: string; info?: string } | null>(null);
  const [reading, setReading] = useState(false);
  const [fixing, setFixing] = useState<number | null>(null);
  const [mode, setMode] = useState<'add' | 'replace'>('add');
  const [publishing, start] = useTransition();

  const onFile = async (file: File | undefined) => {
    setRows(null); setNote(null); setFixing(null);
    if (!file) return;
    setReading(true);
    try {
      const r = mapRows(await readXlsx(await file.arrayBuffer()), today);
      if (!r.rows.length) setNote({ error: m.none });
      else if (r.rows.length > IMPORT_MAX) setNote({ error: fill(m.tooMany, { n: IMPORT_MAX }) });
      else { setRows(r.rows); setNote(r.headerLine == null ? { info: m.noHeader } : null); }
    } catch {
      setNote({ error: m.unreadable });
    }
    setReading(false);
  };
  const applyFix = (line: number) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const { trip, problems } = tripFromForm(new FormData(e.currentTarget));
    setRows((list) => list && list.map((r) => (r.line === line ? { ...r, trip, problems, fixed: true } : r)));
    if (!problems.length) setFixing(null);
  };
  const good = rows?.filter((r) => !r.problems.length) ?? [];
  const publish = () => start(async () => {
    const r = await importTripsAction({ locale, lang, mode, rows: good.map((x) => x.trip) });
    if (r.error) { toast('error', r.error); return; }
    toast('success', r.ok);
    onClose();
  });
  const radio = (v: 'add' | 'replace', label: string): ReactNode => (
    <label className="flex cursor-pointer items-center gap-2 rounded-xs border border-transparent bg-bg px-3 py-2 text-sm text-ink has-[:checked]:border-primary has-[:checked]:bg-tint">
      <input type="radio" name="pt-mode" checked={mode === v} onChange={() => setMode(v)} className="accent-primary" />{label}
    </label>
  );

  return (
    <div className="mx-5 mt-4 flex flex-col gap-4 rounded-xs border border-line p-4 sm:mx-6">
      <div className="flex flex-col gap-2">
        <label className="text-sm text-ink" htmlFor="pt-file">{m.pick}</label>
        <input id="pt-file" type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" onChange={(e) => void onFile(e.target.files?.[0])}
          className="block w-full max-w-xl text-sm text-body file:me-3 file:h-10 file:cursor-pointer file:rounded-xs file:border-0 file:bg-primary file:px-4 file:text-sm file:text-white hover:file:bg-primary-deep" />
        <p className="text-xs text-muted">{m.hint}</p>
      </div>
      {reading && <p className="text-sm text-muted">{m.reading}</p>}
      {note?.error && <Alert>{note.error}</Alert>}
      {note?.info && <Alert tone="info">{note.info}</Alert>}
      {rows && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base text-ink">{m.preview}</h3>
            <p className="text-sm text-body">{fill(m.summary, { ok: good.length, bad: rows.length - good.length })}{rows.length > good.length && <span className="text-accent-text"> {m.excluded}</span>}</p>
          </div>
          <div className="overflow-x-auto rounded-xs border border-line">
            <table className="w-full text-start text-sm text-body">
              <Head t={t} lead={[t.cols.line]} tail={[t.cols.problems, '']} />
              <tbody className="[&>tr]:border-b [&>tr]:border-line [&>tr:last-child]:border-0">
                {rows.map((r) => {
                  const bad = r.problems.length > 0;
                  const fid = `pt-fix-${r.line}`;
                  return (
                    <tr key={r.line} className={bad ? 'bg-danger-tint/50' : undefined}>
                      <td className={cx(td, 'text-xs text-muted')}>{r.line}</td>
                      {fixing === r.line
                        ? <TripCells form={fid} v={r.trip} lang={lang} t={t} bad={r.problems[0]} />
                        : <TripView v={r.trip} lang={lang} t={t} departLabel={fmtDay(r.trip.departOn, lang)} arriveLabel={fmtDay(r.trip.arriveOn, lang)} />}
                      <td className={cx(td, 'min-w-40 text-xs')}>
                        {bad ? <ul className="flex flex-col gap-0.5 text-accent-text">{r.problems.map((p) => <li key={p}>{t.problems[p]}</li>)}</ul> : <Badge tone="success">{m.ready}</Badge>}
                      </td>
                      <td className={td}>
                        <div className="flex gap-1">
                          {fixing === r.line
                            ? <form id={fid} onSubmit={applyFix(r.line)} noValidate><button className={cx(btn, btnTone.primary)}>{m.apply}</button></form>
                            : <button type="button" onClick={() => setFixing(r.line)} className={cx(btn, bad ? btnTone.primary : btnTone.plain)}>{bad ? m.fix : t.edit}</button>}
                          <button type="button" onClick={() => { setRows((list) => list && list.filter((x) => x.line !== r.line)); if (fixing === r.line) setFixing(null); }} className={cx(btn, btnTone.danger)}>{m.remove}</button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-ink">{m.mode}</span>
            {radio('add', m.modeAdd)}
            {radio('replace', m.modeReplace)}
            <button type="button" disabled={!good.length || publishing || fixing != null} aria-busy={publishing} onClick={publish} className={cx(btn, 'ms-auto h-10 px-5', btnTone.accent)}>
              <Icon name="upload" size={16} />{m.publish} ({good.length})
            </button>
          </div>
        </>
      )}
    </div>
  );
}
