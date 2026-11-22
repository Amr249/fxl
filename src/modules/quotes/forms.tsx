'use client';

import { dict as ordersDict } from '@/modules/orders/i18n';
import { useMemo, useState } from 'react';
import { Alert, Button, Choice, Field, FormSection, IconButton, Input, Select, Textarea } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { FileUpload } from '@/ui/upload';
import { acceptQuoteAction, rejectQuoteAction, requestInfoAction, respondAction, sendQuoteAction, staffMoveAction, submitDraftAction, type FlowState } from './actions';
import { dict } from './i18n';

function Feedback({ state }: { state: FlowState }) {
  if (!state) return null;
  if (state.error)
    return (
      <Alert tone="danger">
        {state.error}
        {!!state.missing?.length && <ul className="mt-1 list-disc ps-5">{state.missing.map((m) => <li key={m}>{m}</li>)}</ul>}
      </Alert>
    );
  return state.ok ? <Alert tone="success">{state.ok}</Alert> : null;
}

const Hidden = ({ locale, orderId }: { locale: string; orderId: string }) => (
  <><input type="hidden" name="locale" value={locale} /><input type="hidden" name="orderId" value={orderId} /></>
);

// ------------------------------------------------------------------ customer

export function SubmitDraftForm({ locale, orderId }: { locale: string; orderId: string }) {
  const t = dict(locale);
  const o = ordersDict(locale).common;
  const [state, onSubmit, pending] = useFormAction(submitDraftAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Hidden locale={locale} orderId={orderId} />
      {!state?.ok && (
        <label className="flex items-start gap-3 rounded-xs bg-bg p-4 text-sm leading-relaxed text-ink">
          <input type="checkbox" name="prohibitedAck" value="on" className="mt-1 size-4 shrink-0 accent-primary" />
          <span>{o.prohibitedBefore}<a href={`/api/go/prohibited?locale=${locale}`} target="_blank" rel="noopener" className="text-primary underline underline-offset-4 hover:text-accent-text">{o.prohibitedLink}</a>{o.prohibitedAfter}</span>
        </label>
      )}
      <Feedback state={state} />
      {!state?.ok && <div><SubmitButton variant="accent" pending={pending} icon="send">{t.sendForPricing}</SubmitButton></div>}
    </form>
  );
}

export function RespondForm({ locale, orderId }: { locale: string; orderId: string }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction(respondAction, null);
  if (state?.ok) return <Alert tone="success">{state.ok}</Alert>;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <Hidden locale={locale} orderId={orderId} />
      <Field label={t.response} hint={t.responseHint}>
        <Textarea name="message" required minLength={5} maxLength={4000} />
      </Field>
      <Field label={t.attach} optional={locale === 'en' ? 'optional' : 'اختياري'}>
        <FileUpload name="files" orderId={orderId} locale={locale} kind="other" />
      </Field>
      <Feedback state={state} />
      <div><SubmitButton variant="accent" pending={pending} icon="send">{t.respond}</SubmitButton></div>
    </form>
  );
}

/** Accept (two-step confirm) and reject (reason required). */
export function QuoteResponse({ locale, orderId, quoteId }: { locale: string; orderId: string; quoteId: number }) {
  const t = dict(locale);
  const [mode, setMode] = useState<'idle' | 'confirm' | 'reject'>('idle');
  const [aState, onAccept, aPending] = useFormAction(acceptQuoteAction, null);
  const [rState, onReject, rPending] = useFormAction(rejectQuoteAction, null);
  const [reason, setReason] = useState('');

  if (aState?.ok) return <Alert tone="success">{aState.ok}</Alert>;
  if (rState?.ok) return <Alert tone="info">{rState.ok}</Alert>;

  if (mode === 'reject')
    return (
      <form onSubmit={onReject} onChange={(e) => { const el = e.target as unknown as HTMLInputElement; if (el.name === 'reason') setReason(el.value); }} className="flex flex-col gap-5 rounded-xs bg-bg p-4 sm:p-5">
        <Hidden locale={locale} orderId={orderId} />
        <input type="hidden" name="quoteId" value={quoteId} />
        <div className="flex flex-col gap-1">
          <p className="text-base text-ink">{t.rejectTitle}</p>
          <p className="text-sm text-body">{t.rejectSub}</p>
        </div>
        <div className="[&_label]:bg-white">
          <Choice name="reason" cols={1} options={Object.entries(t.reasons).map(([value, label]) => ({ value, label }))} />
        </div>
        <Field label={t.rejectDetails} hint={t.rejectDetailsHint} optional={reason === 'other' ? undefined : locale === 'en' ? 'optional' : 'اختياري'}>
          <Textarea name="details" maxLength={1000} required={reason === 'other'} className="bg-white" />
        </Field>
        <Feedback state={rState} />
        <div className="flex flex-wrap gap-2">
          <SubmitButton variant="danger" pending={rPending} icon="close">{t.rejectSend}</SubmitButton>
          <Button type="button" variant="white" icon={false} onClick={() => setMode('idle')}>{t.keep}</Button>
        </div>
      </form>
    );

  return (
    <div className="flex flex-col gap-3">
      {mode === 'confirm' && <Alert tone="info">{t.acceptConfirm}</Alert>}
      <Feedback state={aState} />
      <div className="flex flex-wrap items-center gap-2">
        {mode === 'confirm' ? (
          <form onSubmit={onAccept}>
            <Hidden locale={locale} orderId={orderId} />
            <input type="hidden" name="quoteId" value={quoteId} />
            <SubmitButton variant="accent" pending={aPending} icon="check">{t.accept}</SubmitButton>
          </form>
        ) : (
          <Button type="button" variant="accent" icon="check" onClick={() => setMode('confirm')}>{t.accept}</Button>
        )}
        {mode === 'confirm'
          ? <Button type="button" variant="white" icon={false} onClick={() => setMode('idle')}>{t.keep}</Button>
          : <Button type="button" variant="outline" icon="close" onClick={() => setMode('reject')}>{t.reject}</Button>}
      </div>
      <p className="text-xs text-muted">{t.acceptHint}</p>
    </div>
  );
}

// ------------------------------------------------------------------ staff

export function StaffMoveForm({ locale, orderId, targets }: { locale: string; orderId: string; targets: { value: string; label: string }[] }) {
  const t = dict(locale).staff;
  const [state, onSubmit, pending] = useFormAction(staffMoveAction, null);
  if (!targets.length) return <p className="text-sm text-muted">{t.noMoves}</p>;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Hidden locale={locale} orderId={orderId} />
      <Field label={t.moveTo}>
        <Select name="to" required defaultValue="">
          <option value="" disabled>{locale === 'en' ? '-- Choose --' : '-- اختر --'}</option>
          {targets.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
        </Select>
      </Field>
      <Field label={t.moveNote} hint={t.moveNoteHint}>
        <Textarea name="note" maxLength={2000} className="min-h-20" />
      </Field>
      <Feedback state={state} />
      <div><SubmitButton pending={pending} size="sm">{t.moveSubmit}</SubmitButton></div>
    </form>
  );
}

export function RequestInfoForm({ locale, orderId }: { locale: string; orderId: string }) {
  const t = dict(locale).staff;
  const [state, onSubmit, pending] = useFormAction(requestInfoAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Hidden locale={locale} orderId={orderId} />
      <Field label={t.requestNote} hint={t.requestNoteHint}>
        <Textarea name="note" required minLength={5} maxLength={2000} className="min-h-20" />
      </Field>
      <Feedback state={state} />
      <div><SubmitButton variant="outline" pending={pending} size="sm" icon="send">{t.requestSend}</SubmitButton></div>
    </form>
  );
}

export function CompleteForm({ locale, orderId }: { locale: string; orderId: string }) {
  const t = dict(locale).staff;
  const [state, onSubmit, pending] = useFormAction(staffMoveAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <Hidden locale={locale} orderId={orderId} />
      <input type="hidden" name="to" value="completed" />
      <Feedback state={state} />
      {!state?.ok && <div><SubmitButton pending={pending} size="sm" icon="check">{t.completeSubmit}</SubmitButton></div>}
    </form>
  );
}

type Line = { key: number; labelAr: string; labelEn: string; qty: string; unitPrice: string };
let seq = 0;
const blank = (labelAr = '', labelEn = ''): Line => ({ key: ++seq, labelAr, labelEn, qty: '1', unitPrice: '' });

/** Line editor with live totals. Lines go to the server as one JSON field; the server recomputes every amount. */
export function QuoteEditor({ locale, orderId, initial, defaultCurrency = 'SAR', defaultValidUntil }: {
  locale: string; orderId: string; defaultCurrency?: string; defaultValidUntil: string;
  initial?: { labelAr: string; labelEn: string; qty: string; unitPrice: string }[];
}) {
  const d = dict(locale);
  const t = d.staff;
  const [state, onSubmit, pending] = useFormAction(sendQuoteAction, null);
  const [lines, setLines] = useState<Line[]>(() => (initial?.length ? initial.map((l) => ({ ...blank(), ...l })) : [blank()]));
  const [currency, setCurrency] = useState(defaultCurrency);
  const num = (v: string) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const total = useMemo(() => lines.reduce((a, l) => a + Math.round(num(l.qty) * num(l.unitPrice) * 100) / 100, 0), [lines]);
  const fmt = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const set = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const payload = JSON.stringify(lines.map(({ labelAr, labelEn, qty, unitPrice }) => ({ labelAr, labelEn, qty, unitPrice: unitPrice || '0' })));

  const addPreset = (ar: string, en: string) => setLines((ls) => {
    const empty = ls.find((l) => !l.labelAr && !l.labelEn && !l.unitPrice);
    return empty ? ls.map((l) => (l.key === empty.key ? { ...l, labelAr: ar, labelEn: en } : l)) : [...ls, blank(ar, en)];
  });

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6">
      <Hidden locale={locale} orderId={orderId} />
      <input type="hidden" name="lines" value={payload} />
      <FormSection title={t.presets}>
        <div className="flex flex-wrap gap-2">
          {Object.entries(t.preset).map(([k, [ar, en]]) => (
            <button key={k} type="button" onClick={() => addPreset(ar, en)} className="rounded-xs bg-bg px-3 py-1.5 text-xs text-ink hover:bg-tint hover:text-primary">
              + {locale === 'en' ? en : ar}
            </button>
          ))}
        </div>
      </FormSection>
      <FormSection title={d.item}>
        <ol className="flex flex-col gap-3">
          {lines.map((l, i) => (
            <li key={l.key} className="grid grid-cols-2 gap-2 rounded-xs bg-bg p-3 md:grid-cols-[1fr_1fr_5rem_8rem_8rem_2.5rem] md:items-end md:bg-transparent md:p-0">
              <Field label={t.labelAr} className="col-span-2 md:col-span-1">
                <Input dir="rtl" value={l.labelAr} onChange={(e) => set(l.key, { labelAr: e.target.value })} required className="bg-white md:bg-bg" />
              </Field>
              <Field label={t.labelEn} className="col-span-2 md:col-span-1">
                <Input dir="ltr" value={l.labelEn} onChange={(e) => set(l.key, { labelEn: e.target.value })} required className="bg-white md:bg-bg" />
              </Field>
              <Field label={d.qty}>
                <Input dir="ltr" inputMode="decimal" value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} required className="bg-white md:bg-bg" />
              </Field>
              <Field label={d.unitPrice}>
                <Input dir="ltr" inputMode="decimal" value={l.unitPrice} onChange={(e) => set(l.key, { unitPrice: e.target.value })} required placeholder="0.00" className="bg-white md:bg-bg" />
              </Field>
              <div className="flex flex-col gap-2">
                <span className="text-sm text-muted">{d.amount}</span>
                <span className="flex h-12 items-center text-[15px] text-ink tabular-nums" dir="ltr">{fmt(Math.round(num(l.qty) * num(l.unitPrice) * 100) / 100)}</span>
              </div>
              <div className="col-span-2 flex justify-end md:col-span-1">
                <IconButton name="close" label={`${t.removeLine} ${i + 1}`} tone="plain" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} />
              </div>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={() => setLines((ls) => [...ls, blank()])} className="text-sm text-primary hover:text-accent-text">+ {t.addLine}</button>
          <p className="flex items-baseline gap-3 text-ink"><span className="text-sm text-muted">{t.subtotal}</span><span className="text-2xl text-accent tabular-nums" dir="ltr">{fmt(total)} {currency}</span></p>
        </div>
      </FormSection>
      <FormSection title={d.quote}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.currency}>
            <Select name="currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {['SAR', 'USD', 'SDG'].map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </Field>
          <Field label={t.validUntilField}>
            <Input type="date" name="validUntil" required defaultValue={defaultValidUntil} dir="ltr" />
          </Field>
        </div>
        <Field label={t.noteField} hint={t.noteHint}>
          <Textarea name="notes" maxLength={3000} />
        </Field>
      </FormSection>
      <Feedback state={state} />
      <div><SubmitButton pending={pending} icon="send">{t.sendQuote}</SubmitButton></div>
    </form>
  );
}
