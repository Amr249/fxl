'use client';

import Link from '@/ui/link';
import { useRef, useState, type ReactNode } from 'react';
import { fill } from '@/lib/i18n';
import { matches } from '@/lib/search';
import { Alert, Badge, Field, Icon, Input, LocalSearch, Select, cx, inputCls } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { toast } from '@/ui/toast';
import { dict } from './i18n';
import { volumeAction, receiptCheckAction, receiptConditionAction, receiptLinesAction, receiptOrderAction, receiptPhotosAction, shipBatchAction, statementAction, waybillAction, type OpsState, type WaybillState } from './ops-actions';
import { opsDict } from './ops-i18n';
import { GOODS_MATCH, PERMITS, RECEIPT_CONDITIONS, WAYBILL_MODES } from './schema';
import { waybillDict } from './waybill-i18n';

const UPLOAD_ERR = {
  ar: { size: 'الملف أكبر من 15 ميجابايت', type: 'نوع الملف غير مدعوم', save: 'تعذّر رفع الملف، حاول مرة أخرى', auth: 'انتهت الجلسة، سجّل الدخول من جديد', uploaded: 'تم رفع الصورة.' },
  en: { size: 'The file is larger than 15 MB', type: 'This file type is not supported', save: 'Upload failed, try again', auth: 'Your session ended, sign in again', uploaded: 'Photo uploaded.' },
} as const;

type Shot = { id: string; name: string; mime: string };

/**
 * Photo picker for warehouse staff on a phone: one button opens the camera, the other the device's files.
 * Each photo goes to /api/files at once (same route as FileUpload); the ids are posted with the form as `name`.
 */
export function PhotoCapture({ name, customerId, locale }: { name: string; customerId: string; locale: string }) {
  const d = opsDict(locale);
  const e = locale !== 'ar' ? UPLOAD_ERR.en : UPLOAD_ERR.ar;
  const [shots, setShots] = useState<Shot[]>([]);
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setError(null);
    const fail = (m: string) => { setError(m); toast('error', m); };
    let added = 0;
    for (const f of [...list]) {
      if (f.size > 15 * 1024 * 1024) { fail(e.size); continue; }
      setBusy((b) => b + 1);
      const fd = new FormData();
      fd.append('file', f);
      fd.append('kind', 'product');
      fd.append('customerId', customerId);
      try {
        const r = await fetch('/api/files', { method: 'POST', body: fd });
        const j = await r.json();
        if (!r.ok) fail(e[(j.error as keyof typeof e) ?? 'save'] ?? e.save);
        else { setShots((s) => [...s, { id: j.id, name: j.name, mime: j.mime }]); added++; }
      } catch { fail(e.save); }
      setBusy((b) => b - 1);
    }
    if (added) toast('success', e.uploaded);
    if (camera.current) camera.current.value = '';
    if (gallery.current) gallery.current.value = '';
  }

  const btn = 'flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xs border border-dashed border-line bg-bg px-4 text-sm text-ink transition-colors hover:border-primary hover:bg-tint';
  return (
    <div className="flex flex-col gap-2">
      {shots.map((s) => <input key={s.id} type="hidden" name={name} value={s.id} />)}
      <div className="flex gap-2">
        <label className={btn}>
          <Icon name="eye" size={18} className="text-primary" />{d.camera}
          <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(ev) => upload(ev.target.files)} />
        </label>
        <label className={btn}>
          <Icon name="upload" size={18} className="text-primary" />{d.gallery}
          <input ref={gallery} type="file" accept="image/*,.heic,.pdf" multiple className="sr-only" onChange={(ev) => upload(ev.target.files)} />
        </label>
      </div>
      {busy > 0 && <p className="text-xs text-muted" role="status">{d.uploading}</p>}
      {error && <p className="text-xs text-accent-text" role="alert">{error}</p>}
      {!!shots.length && (
        <ul className="flex flex-wrap gap-2">
          {shots.map((s) => (
            <li key={s.id} className="relative size-16 overflow-hidden rounded-xs bg-bg">
              {s.mime.startsWith('image/')
                // eslint-disable-next-line @next/next/no-img-element -- private file, served by /api/files after the session check
                ? <img src={`/api/files/${s.id}`} alt={s.name} className="size-full object-cover" />
                : <span className="grid size-full place-items-center px-1 text-center text-[10px] text-primary"><bdi>{s.name.slice(-12)}</bdi></span>}
              <button type="button" aria-label={d.remove} onClick={() => setShots((x) => x.filter((y) => y.id !== s.id))}
                className="absolute end-0 top-0 grid size-6 place-items-center bg-white/90 text-accent-text"><Icon name="close" size={14} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Result({ state }: { state: OpsState }) {
  if (state?.error) return <Alert>{state.error}</Alert>;
  if (state?.ok) return <Alert tone="success">{state.ok}</Alert>;
  return null;
}

/** Adds photos of one stage (received / before packing / after packing) to a receipt. */
export function AddPhotosForm({ locale, receiptId, customerId, kind }: { locale: string; receiptId: string; customerId: string; kind: string }) {
  const d = opsDict(locale);
  const [state, onSubmit, pending] = useFormAction<OpsState>(receiptPhotosAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={receiptId} />
      <input type="hidden" name="kind" value={kind} />
      <div key={state?.at ?? 'form'}><PhotoCapture name="photos" customerId={customerId} locale={locale} /></div>
      {state?.error && <Alert>{state.error}</Alert>}
      <div><SubmitButton size="sm" variant="primary" icon="check" pending={pending}>{d.addPhotos}</SubmitButton></div>
    </form>
  );
}

type Slip = { shippingMark: string; mode: string | null; pieces: number | null; contactPhone: string | null; cartonSizes: string | null; receivedOn: string };

/** The waybill's own fields (the rest of the slip is the receipt: product, cartons, weight, volume). */
export function SlipFields({ locale, v, err }: { locale: string; v: Slip; err: (f: string) => string | undefined }) {
  const w = waybillDict(locale);
  return (
    <div className="grid gap-5 sm:grid-cols-2 md:grid-cols-3">
      <Field label={w.mark} error={err('shippingMark')}><Input name="shippingMark" defaultValue={v.shippingMark} maxLength={120} dir="ltr" className="text-start" /></Field>
      <Field label={w.mode} error={err('mode')}>
        <Select name="mode" defaultValue={v.mode ?? ''}>
          <option value="">{w.choose}</option>
          {WAYBILL_MODES.map((k) => <option key={k} value={k}>{w.modes[k]}</option>)}
        </Select>
      </Field>
      <Field label={w.receivedOn} error={err('receivedOn')}><Input name="receivedOn" type="date" defaultValue={v.receivedOn} dir="ltr" className="text-start" /></Field>
      <Field label={w.pieces} error={err('pieces')}><Input name="pieces" type="number" inputMode="numeric" min={0} defaultValue={v.pieces ?? ''} dir="ltr" className="text-start tabular-nums" /></Field>
      <Field label={w.phone} error={err('contactPhone')}><Input name="contactPhone" type="tel" defaultValue={v.contactPhone ?? ''} maxLength={40} dir="ltr" className="text-start" /></Field>
      <Field label={w.sizes} error={err('cartonSizes')}><Input name="cartonSizes" defaultValue={v.cartonSizes ?? ''} maxLength={500} placeholder={w.sizesPh} dir="ltr" className="text-start" /></Field>
    </div>
  );
}

/** Fills in or corrects the waybill of a receipt. */
export function WaybillForm({ locale, receiptId, v }: { locale: string; receiptId: string; v: Slip & { description: string | null; cartons: number; weightKg: string | null; cbm: string | null } }) {
  const w = waybillDict(locale);
  const s = dict(locale).staff;
  const [state, onSubmit, pending] = useFormAction<WaybillState>(waybillAction, null);
  const err = (f: string) => state?.fields?.[f];
  const num = 'text-start tabular-nums';
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={receiptId} />
      <Field label={w.goods} error={err('description')}><Input name="description" defaultValue={v.description ?? ''} maxLength={2000} /></Field>
      <div className="grid gap-5 sm:grid-cols-3">
        <Field label={s.cartons} error={err('cartons')}><Input name="cartons" type="number" inputMode="numeric" min={1} defaultValue={v.cartons} dir="ltr" className={num} /></Field>
        <Field label={s.weightKg} error={err('weightKg')}><Input name="weightKg" type="number" inputMode="decimal" min={0} step="0.01" defaultValue={v.weightKg ?? ''} dir="ltr" className={num} /></Field>
        <Field label={s.cbm} error={err('cbm')}><Input name="cbm" type="number" inputMode="decimal" min={0} step="0.001" defaultValue={v.cbm ?? ''} dir="ltr" className={num} /></Field>
      </div>
      <SlipFields locale={locale} v={v} err={err} />
      <Result state={state} />
      <div className="flex justify-end"><SubmitButton variant="primary" icon="check" pending={pending}>{w.save}</SubmitButton></div>
    </form>
  );
}

/** Which of the customer's orders the goods belong to. */
export function ReceiptOrderForm({ locale, receiptId, orderId, orders, disabled }: { locale: string; receiptId: string; orderId: string | null; orders: { id: string; label: string }[]; disabled?: boolean }) {
  const d = opsDict(locale);
  const [state, onSubmit, pending] = useFormAction<OpsState>(receiptOrderAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={receiptId} />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <Field label={d.forOrder} className="sm:flex-1">
          <Select name="orderId" defaultValue={orderId ?? ''} disabled={disabled}>
            <option value="">{d.noOrder}</option>
            {orders.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </Select>
        </Field>
        {!disabled && <SubmitButton variant="primary" icon="check" pending={pending}>{d.save}</SubmitButton>}
      </div>
      <Result state={state} />
    </form>
  );
}

/** Match with the order (a reason when it does not match) and permits; used when recording goods and on the receipt page. */
export function CheckFields({ locale, match, note, permits }: { locale: string; match?: string | null; note?: string | null; permits?: string | null }) {
  const c = dict(locale).check;
  const [m, setM] = useState(match ?? '');
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={c.matchLabel}>
        <Select name="goodsMatch" value={m} onChange={(e) => setM(e.target.value)}>
          <option value="">{c.unset}</option>
          {GOODS_MATCH.map((k) => <option key={k} value={k}>{c.match[k]}</option>)}
        </Select>
      </Field>
      <Field label={c.permitsLabel}>
        <Select name="permits" defaultValue={permits ?? ''}>
          <option value="">{c.unset}</option>
          {PERMITS.map((k) => <option key={k} value={k}>{c.permits[k]}</option>)}
        </Select>
      </Field>
      {m === 'mismatch' && <>
        <Field label={c.customerReason} className="sm:col-span-2">
          <Input name="customerReason" maxLength={300} />
          <span className="text-xs text-muted">{c.mismatchHint}</span>
        </Field>
        <Field label={c.note} className="sm:col-span-2"><Input name="matchNote" defaultValue={note ?? ''} maxLength={1000} /></Field>
      </>}
    </div>
  );
}

export function VolumeForm({ locale, receiptId, orderId, expected, received }: {
  locale: string; receiptId: string; orderId: string; expected: number; received: number;
}) {
  const c = dict(locale).check;
  const [state, onSubmit, pending] = useFormAction<OpsState>(volumeAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="receiptId" value={receiptId} />
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="expected" value={expected} />
      <input type="hidden" name="received" value={received} />
      {expected !== received && <p className="text-sm text-muted">{c.volumeHint}</p>}
      <SubmitButton variant="primary" icon="check" pending={pending}>
        {expected === received ? c.confirmMatch : c.confirmDifference}
      </SubmitButton>
      <Result state={state} />
    </form>
  );
}

export function CheckForm({ locale, receiptId, ...v }: { locale: string; receiptId: string; match: string | null; note: string | null; permits: string | null }) {
  const d = opsDict(locale);
  const [state, onSubmit, pending] = useFormAction<OpsState>(receiptCheckAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={receiptId} />
      <CheckFields locale={locale} {...v} />
      <div className="flex justify-end"><SubmitButton variant="primary" icon="check" pending={pending}>{d.save}</SubmitButton></div>
      <Result state={state} />
    </form>
  );
}

/** ok / short / damaged with a note for staff. */
export function ConditionForm({ locale, receiptId, condition, note }: { locale: string; receiptId: string; condition: string; note: string | null }) {
  const d = opsDict(locale);
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<OpsState>(receiptConditionAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={receiptId} />
      <div className="grid gap-3 sm:grid-cols-[200px_minmax(0,1fr)_auto] sm:items-end">
        <Field label={d.condition}>
          <Select name="condition" defaultValue={condition}>
            {RECEIPT_CONDITIONS.map((c) => <option key={c} value={c}>{t.condition[c]}</option>)}
          </Select>
        </Field>
        <Field label={d.conditionNote}><Input name="conditionNote" defaultValue={note ?? ''} maxLength={1000} /></Field>
        <SubmitButton variant="primary" icon="check" pending={pending}>{d.save}</SubmitButton>
      </div>
      <Result state={state} />
    </form>
  );
}

export type LineRow = { purchaseItemId?: number; name: string; qty: string; condition: string; note: string; expected?: number };

/**
 * Items counted in a receipt. Rows that come from the order's purchase items keep their name and show the ordered quantity;
 * staff can add free rows for anything else. Any row can be marked short / damaged with a note.
 */
export function LinesForm({ locale, receiptId, initial }: { locale: string; receiptId: string; initial: LineRow[] }) {
  const d = opsDict(locale);
  const t = dict(locale);
  const [rows, setRows] = useState<(LineRow & { key: number })[]>(() => initial.map((r, i) => ({ ...r, key: i })));
  const next = useRef(initial.length);
  const [state, onSubmit, pending] = useFormAction<OpsState>(receiptLinesAction, null);
  const small = cx(inputCls, 'h-10 px-3 text-sm');
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={receiptId} />
      <ul className="flex flex-col gap-2">
        {rows.map((r) => (
          <li key={r.key} className="grid grid-cols-2 gap-2 rounded-xs bg-bg p-3 sm:grid-cols-[minmax(0,2fr)_110px_150px_minmax(0,2fr)_40px] sm:items-center">
            <input type="hidden" name="lineItem" value={r.purchaseItemId ?? ''} />
            {r.purchaseItemId
              ? <><input type="hidden" name="lineName" value={r.name} /><span className="col-span-2 text-sm text-ink sm:col-span-1"><bdi>{r.name}</bdi></span></>
              : <input name="lineName" defaultValue={r.name} maxLength={200} placeholder={d.lineName} aria-label={d.lineName} className={cx(small, 'col-span-2 bg-white sm:col-span-1')} />}
            <span className="flex items-center gap-2">
              <input name="lineQty" defaultValue={r.qty} inputMode="numeric" dir="ltr" autoComplete="off" placeholder={d.lineQty} aria-label={d.lineQty} className={cx(small, 'bg-white text-start tabular-nums')} />
              {r.expected != null && <span className="shrink-0 text-xs text-muted">{fill(d.of, { n: r.expected })}</span>}
            </span>
            <select name="lineCondition" defaultValue={r.condition} aria-label={d.condition} className={cx(small, 'appearance-auto bg-white')}>
              {RECEIPT_CONDITIONS.map((c) => <option key={c} value={c}>{t.condition[c]}</option>)}
            </select>
            <input name="lineNote" defaultValue={r.note} maxLength={500} placeholder={d.lineNote} aria-label={d.lineNote} className={cx(small, r.purchaseItemId ? 'col-span-2 sm:col-span-1' : '', 'bg-white')} />
            {r.purchaseItemId ? <span className="hidden sm:block" /> : (
              <button type="button" aria-label={d.remove} onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))}
                className="grid size-10 place-items-center rounded-xs text-muted hover:bg-white hover:text-accent-text"><Icon name="close" size={16} /></button>
            )}
          </li>
        ))}
      </ul>
      <Result state={state} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={() => setRows((x) => [...x, { key: next.current++, name: '', qty: '', condition: 'ok', note: '' }])}
          className="inline-flex h-10 items-center gap-2 rounded-xs bg-bg px-4 text-sm text-primary hover:bg-tint"><Icon name="plus" size={16} />{d.addLine}</button>
        <SubmitButton variant="primary" icon="check" pending={pending}>{d.save}</SubmitButton>
      </div>
    </form>
  );
}

/** An open consolidation batch leaves with one of the customer's shipments that is not delivered yet. */
export function BatchShipForm({ locale, batchId, shipments }: { locale: string; batchId: string; shipments: { id: number; trackingNo: string; orderNo: string }[] }) {
  const d = opsDict(locale);
  const [state, onSubmit, pending] = useFormAction<OpsState>(shipBatchAction, null);
  if (!shipments.length) return <p className="text-xs text-muted">{d.noShipments}</p>;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={batchId} />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Select name="shipmentId" aria-label={d.shipment} dir="ltr" className="bg-white sm:flex-1">
          {shipments.map((s) => <option key={s.id} value={s.id}>{s.trackingNo} · {s.orderNo}</option>)}
        </Select>
        <SubmitButton variant="primary" icon="ship" pending={pending}>{d.linkShipment}</SubmitButton>
      </div>
      {state?.error && <Alert>{state.error}</Alert>}
    </form>
  );
}

export type StatementRow = {
  id: string; receiptNo: string; date: string; description: string; cartons: number; kg: string; cbm: string;
  condition: string; conditionFlag: boolean; orderNo: string | null; ready: ReactNode; batchNo: string | null; href: string;
};

export type PagerText = { prev: string; next: string; of: string; range: string; label: string };

/**
 * The staff Pager's look for a list that is paged in the browser: the arrows are buttons, not links. For lists with
 * checkboxes, where every row is loaded so that ticks survive a page change and "select all" covers the whole list.
 * Renders nothing when everything fits on one page.
 */
export function ClientPager({ s, page, total, size, onPage }: { s: PagerText; page: number; total: number; size: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages <= 1) return null;
  const cur = Math.min(Math.max(1, page), pages);
  const btn = 'inline-flex h-10 items-center gap-2 rounded-xs bg-bg px-4 text-sm text-ink hover:bg-tint hover:text-primary disabled:cursor-default disabled:text-muted disabled:opacity-50 disabled:hover:bg-bg disabled:hover:text-muted';
  return (
    <nav aria-label={s.label} className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4 text-sm text-muted sm:px-6">
      <span aria-live="polite">{fill(s.range, { from: (cur - 1) * size + 1, to: Math.min(total, cur * size), n: total })} · {fill(s.of, { p: cur, n: pages })}</span>
      <div className="flex gap-2">
        <button type="button" disabled={cur <= 1} onClick={() => onPage(cur - 1)} className={btn}><Icon name="chevron-left" size={16} />{s.prev}</button>
        <button type="button" disabled={cur >= pages} onClick={() => onPage(cur + 1)} className={btn}>{s.next}<Icon name="chevron-right" size={16} /></button>
      </div>
    </nav>
  );
}

/**
 * Goods statement with checkboxes: mark the selected receipts ready / not ready, or consolidate them into one batch. `readOnly` = the table alone.
 * Every row is given; 20 are shown at a time. Ticks are kept from page to page, "select all" takes the whole statement,
 * and the ticked rows that are not on screen are sent as hidden fields.
 */
export function StatementTable({ locale, customerId, rows: allRows, totals, readOnly, pager, size = 20 }: { locale: string; customerId: string; rows: StatementRow[]; totals: { cartons: string; kg: string; cbm: string }; readOnly?: boolean; pager: PagerText; size?: number }) {
  const d = opsDict(locale);
  const [picked, setPicked] = useState<string[]>([]);
  const [at, setAt] = useState(1);
  const [q, setQ] = useState('');
  const hits = allRows.filter((r) => matches(q, r.receiptNo, r.description, r.orderNo, r.batchNo));
  const page = Math.min(at, Math.max(1, Math.ceil(hits.length / size)));
  const rows = hits.slice((page - 1) * size, page * size);
  const offScreen = picked.filter((id) => !rows.some((r) => r.id === id) && allRows.some((r) => r.id === id));
  const [state, onSubmit, pending] = useFormAction<OpsState>(statementAction, null);
  // "select all" takes what the search shows; ticks made before it stay
  const all = hits.length > 0 && hits.every((r) => picked.includes(r.id));
  const toggleAll = () => setPicked((p) => (all ? p.filter((id) => !hits.some((r) => r.id === id)) : [...new Set([...p, ...hits.map((r) => r.id)])]));
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const th = 'px-3 py-3 text-start font-normal whitespace-nowrap';
  const td = 'px-3 py-3 align-middle';
  const op = (value: string, label: string, primary?: boolean) => (
    <button name="op" value={value} disabled={pending || !picked.length}
      className={cx('inline-flex h-11 items-center justify-center rounded-xs px-4 text-sm transition-colors disabled:opacity-50', primary ? 'bg-primary text-white hover:bg-primary-deep' : 'bg-bg text-primary hover:bg-tint')}>{label}</button>
  );
  const table = (
    <>
      <div className="border-b border-line p-5 sm:p-6"><LocalSearch value={q} onChange={(v) => { setQ(v); setAt(1); }} placeholder={dict(locale).searchGoods} className="sm:max-w-md" /></div>
      <div className="overflow-x-auto">
        <table className="w-full text-start text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              {!readOnly && <th className={th}><input type="checkbox" className="size-5 accent-primary" checked={all} aria-label={d.selectAll} onChange={toggleAll} /></th>}
              {[d.col.date, d.col.receipt, d.col.description, d.col.cartons, d.col.kg, d.col.cbm, d.col.condition, d.col.order, d.col.ready, d.col.batch].map((h) => <th key={h} className={th}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={cx('border-b border-line', picked.includes(r.id) && 'bg-tint')}>
                {!readOnly && <td className={td}><input type="checkbox" name="ids" value={r.id} className="size-5 accent-primary" checked={picked.includes(r.id)} onChange={() => toggle(r.id)} aria-label={r.receiptNo} /></td>}
                <td className={cx(td, 'whitespace-nowrap')}>{r.date}</td>
                <td className={cx(td, 'whitespace-nowrap')}><Link href={r.href} className="text-primary hover:text-accent-text"><bdi dir="ltr">{r.receiptNo}</bdi></Link></td>
                <td className={cx(td, 'min-w-48 max-w-xs')}>{r.description || '—'}</td>
                <td className={cx(td, 'tabular-nums')} dir="ltr">{r.cartons}</td>
                <td className={cx(td, 'tabular-nums')} dir="ltr">{r.kg}</td>
                <td className={cx(td, 'tabular-nums')} dir="ltr">{r.cbm}</td>
                <td className={cx(td, 'whitespace-nowrap')}>{r.conditionFlag ? <Badge tone="accent">{r.condition}</Badge> : r.condition}</td>
                <td className={cx(td, 'whitespace-nowrap')}>{r.orderNo ? <bdi dir="ltr">{r.orderNo}</bdi> : '—'}</td>
                <td className={cx(td, 'whitespace-nowrap')}>{r.ready}</td>
                <td className={cx(td, 'whitespace-nowrap')}>{r.batchNo ? <bdi dir="ltr">{r.batchNo}</bdi> : '—'}</td>
              </tr>
            ))}
            <tr className="text-ink">
              {!readOnly && <td className={td} />}<td className={td} colSpan={3}>{d.total}</td>
              <td className={cx(td, 'tabular-nums')} dir="ltr">{totals.cartons}</td>
              <td className={cx(td, 'tabular-nums')} dir="ltr">{totals.kg}</td>
              <td className={cx(td, 'tabular-nums')} dir="ltr">{totals.cbm}</td>
              <td className={td} colSpan={4} />
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
  const foot = <ClientPager s={pager} page={page} total={hits.length} size={size} onPage={setAt} />;
  if (readOnly) return <>{table}{foot}</>;
  return (
    <form onSubmit={(e) => { onSubmit(e); setPicked([]); }} className="flex flex-col">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="customerId" value={customerId} />
      {offScreen.map((id) => <input key={id} type="hidden" name="ids" value={id} />)}
      {table}
      {foot}
      <div className="flex flex-col gap-3 border-t border-line p-5 sm:p-6">
        {state?.error && <Alert>{state.error}</Alert>}
        {state?.ok && <Alert tone="success">{state.ok}</Alert>}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted">{fill(d.selected, { n: picked.length })}</span>
          {op('ready', d.markReady, true)}
          {op('unready', d.markNotReady)}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input name="note" maxLength={1000} placeholder={d.batchNote} aria-label={d.batchNote} className="h-11 text-sm sm:flex-1" />
          {op('consolidate', d.consolidate, true)}
        </div>
      </div>
    </form>
  );
}
