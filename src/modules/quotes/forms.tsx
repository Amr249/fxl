'use client';

import { pick } from '@/lib/i18n';
import { dict as ordersDict } from '@/modules/orders/i18n';
import { useMemo, useState } from 'react';
import { Alert, Button, Choice, Field, FormSection, IconButton, Input, Select, Textarea } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { FileUpload } from '@/ui/upload';
import { acceptQuoteAction, approveCreditAction, approveQuoteAction, rejectApprovalAction, rejectCreditAction, requestCreditAction, rejectQuoteAction, requestInfoAction, respondAction, sendQuoteAction, staffAnswerQuoteAction, staffMoveAction, staffSubmitDraftAction, submitDraftAction, type FlowState } from './actions';
import { BEHALF_CHANNELS } from './behalf';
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
      <Field label={t.attach} optional={pick(locale, 'اختياري', 'optional', '选填')}>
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
        <Field label={t.rejectDetails} hint={t.rejectDetailsHint} optional={reason === 'other' ? undefined : pick(locale, 'اختياري', 'optional', '选填')}>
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

/** A draft the customer never sent, sent for pricing by an employee. */
export function StaffDraftForm({ locale, orderId }: { locale: string; orderId: string }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction(staffSubmitDraftAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Hidden locale={locale} orderId={orderId} />
      <label className="flex items-start gap-3 text-sm leading-relaxed text-ink">
        <input type="checkbox" name="prohibitedAck" value="on" className="mt-1 size-4 shrink-0 accent-primary" />{t.behalf.ack}
      </label>
      <Feedback state={state} />
      <div><SubmitButton variant="accent" size="sm" pending={pending} icon="send">{t.sendForPricing}</SubmitButton></div>
    </form>
  );
}

/** The customer's answer to the quote, given by phone, WhatsApp… and recorded by an employee. */
export function StaffQuoteAnswer({ locale, orderId, quoteId }: { locale: string; orderId: string; quoteId: number }) {
  const t = dict(locale);
  const b = t.behalf;
  const [answer, setAnswer] = useState<'accept' | 'reject'>('accept');
  const [reason, setReason] = useState('');
  const [state, onSubmit, pending] = useFormAction(staffAnswerQuoteAction, null);
  const choose = pick(locale, '-- اختر --', '-- Choose --', '-- 请选择 --');
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <Hidden locale={locale} orderId={orderId} />
      <input type="hidden" name="quoteId" value={quoteId} />
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={b.title}>
        {(['accept', 'reject'] as const).map((v) => (
          <label key={v} className={`flex min-h-11 cursor-pointer items-center justify-center rounded-xs px-3 text-center text-sm ${answer === v ? 'bg-primary text-white' : 'bg-bg text-ink hover:bg-tint'}`}>
            <input type="radio" name="answer" value={v} checked={answer === v} onChange={() => setAnswer(v)} className="sr-only" />{b[v]}
          </label>
        ))}
      </div>
      {answer === 'reject' && (
        <Field label={b.reason}>
          <Select name="reason" value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="" disabled>{choose}</option>
            {Object.entries(t.reasons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
        </Field>
      )}
      <Field label={b.how}>
        <Select name="how" defaultValue="">
          <option value="" disabled>{choose}</option>
          {BEHALF_CHANNELS.map((x) => <option key={x} value={x}>{b.channels[x]}</option>)}
        </Select>
      </Field>
      <Field label={b.note} hint={b.noteHint} optional={answer === 'reject' && reason === 'other' ? undefined : pick(locale, 'اختياري', 'optional', '选填')}>
        <Textarea name="note" maxLength={500} className="min-h-20" />
      </Field>
      <Feedback state={state} />
      <SubmitButton variant={answer === 'accept' ? 'accent' : 'danger'} size="sm" full pending={pending} icon={answer === 'accept' ? 'check' : 'close'}>{answer === 'accept' ? b.confirmAccept : b.confirmReject}</SubmitButton>
    </form>
  );
}

export function StaffMoveForm({ locale, orderId, targets }: { locale: string; orderId: string; targets: { value: string; label: string }[] }) {
  const t = dict(locale).staff;
  const [state, onSubmit, pending] = useFormAction(staffMoveAction, null);
  if (!targets.length) return <p className="text-sm text-muted">{t.noMoves}</p>;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Hidden locale={locale} orderId={orderId} />
      <Field label={t.moveTo}>
        <Select name="to" required defaultValue="">
          <option value="" disabled>{pick(locale, '-- اختر --', '-- Choose --', '-- 请选择 --')}</option>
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
export function QuoteEditor({ locale, orderId, initial, initialDiscount = '', defaultCurrency = 'USD', defaultValidUntil }: {
  locale: string; orderId: string; defaultCurrency?: string; defaultValidUntil: string; initialDiscount?: string;
  initial?: { labelAr: string; labelEn: string; qty: string; unitPrice: string }[];
}) {
  const d = dict(locale);
  const t = d.staff;
  const [state, onSubmit, pending] = useFormAction(sendQuoteAction, null);
  const [lines, setLines] = useState<Line[]>(() => (initial?.length ? initial.map((l) => ({ ...blank(), ...l })) : [blank()]));
  const [currency, setCurrency] = useState(defaultCurrency);
  const [discount, setDiscount] = useState(initialDiscount);
  const num = (v: string) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const listTotal = useMemo(() => Math.round(lines.reduce((a, l) => a + Math.round(num(l.qty) * num(l.unitPrice) * 100) / 100, 0) * 100) / 100, [lines]);
  const off = Math.max(0, Math.round(num(discount) * 100) / 100);
  const total = Math.round((listTotal - off) * 100) / 100;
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
              + {locale === 'ar' ? ar : en}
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
          <p className="flex items-baseline gap-3 text-ink"><span className="text-sm text-muted">{off > 0 ? t.listPrice : t.subtotal}</span><span className={off > 0 ? 'text-base text-body tabular-nums' : 'text-2xl text-accent tabular-nums'} dir="ltr">{fmt(listTotal)} {currency}</span></p>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Field label={t.discount} optional={pick(locale, 'اختياري', 'optional', '选填')} className="w-44">
            <Input name="discount" dir="ltr" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0.00" aria-invalid={off > 0 && total <= 0} />
          </Field>
          {off > 0 && <p className="flex items-baseline gap-3 text-ink"><span className="text-sm text-muted">{t.afterDiscount}</span><span className="text-2xl text-accent tabular-nums" dir="ltr">{fmt(total)} {currency}</span></p>}
        </div>
      </FormSection>
      <FormSection title={d.quote}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.currency}>
            <Select name="currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {['USD', 'CNY', 'SAR', 'SDG'].map((c) => <option key={c} value={c}>{c}</option>)}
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
      <label className="flex items-start gap-3 rounded-xs bg-bg p-4 text-sm leading-relaxed text-ink">
        <input type="checkbox" name="agreed" value="on" className="mt-1 size-4 shrink-0 accent-primary" />
        <span className="flex flex-col gap-1">{t.agreed}<span className="text-xs text-muted">{t.agreedHint}</span></span>
      </label>
      <Feedback state={state} />
      <div><SubmitButton pending={pending} icon="send">{t.sendQuote}</SubmitButton></div>
    </form>
  );
}

/** The orders list's status cell: the badge's text as a menu of the moves staff may make from this status. */
export function StatusSelect({ locale, orderId, current, targets }: { locale: string; orderId: string; current: string; targets: { value: string; label: string }[] }) {
  const t = dict(locale).staff;
  const [, onSubmit, pending] = useFormAction(staffMoveAction, null);
  return (
    <form onSubmit={onSubmit} onClick={(e) => e.stopPropagation()}>
      <Hidden locale={locale} orderId={orderId} />
      <select name="to" aria-label={t.changeStatus} disabled={pending} defaultValue="" className="max-w-40 cursor-pointer rounded-xs border border-line bg-surface px-2 py-1 text-xs text-ink disabled:opacity-60"
        onChange={(e) => { if (e.currentTarget.value) e.currentTarget.form?.requestSubmit(); }}>
        <option value="" disabled>{current}</option>
        {targets.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
      </select>
    </form>
  );
}

/** Management decides on a discounted quote: one optional note, approve or reject. */
export function ApprovalForm({ locale, quoteId }: { locale: string; quoteId: number }) {
  const t = dict(locale).approvals;
  const [note, setNote] = useState('');
  const [aState, onApprove, aPending] = useFormAction(approveQuoteAction, null);
  const [rState, onReject, rPending] = useFormAction(rejectApprovalAction, null);
  const done = aState?.ok ?? rState?.ok;
  if (done) return <span className="text-sm text-body">{done}</span>;
  const hidden = <><input type="hidden" name="locale" value={locale} /><input type="hidden" name="quoteId" value={quoteId} /><input type="hidden" name="note" value={note} /></>;
  return (
    <div className="flex min-w-56 flex-col gap-2">
      <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder={t.note} aria-label={t.note} className="h-10 text-sm" />
      <div className="flex flex-wrap gap-2">
        <form onSubmit={onApprove}>{hidden}<SubmitButton size="sm" icon="check" pending={aPending} disabled={rPending}>{t.approve}</SubmitButton></form>
        <form onSubmit={onReject}>{hidden}<SubmitButton size="sm" variant="outline" icon="close" pending={rPending} disabled={aPending}>{t.reject}</SubmitButton></form>
      </div>
      <Feedback state={aState?.error ? aState : rState} />
    </div>
  );
}

/** Sales asks for a credit sale on the order: days and a reason. Closed by default so the side column stays short. */
export function CreditRequestForm({ locale, orderId, again }: { locale: string; orderId: string; again?: boolean }) {
  const t = dict(locale).credit;
  const [state, onSubmit, pending] = useFormAction(requestCreditAction, null);
  if (state?.ok) return null; // the card above now shows the request
  return (
    <details className="rounded-xs border border-line">
      <summary className="cursor-pointer list-none px-4 py-3 text-[15px] text-primary">+ {again ? t.again : t.request}</summary>
      <form onSubmit={onSubmit} className="flex flex-col gap-4 px-4 pb-5">
        <Hidden locale={locale} orderId={orderId} />
        <Field label={t.days}>
          <Input name="days" dir="ltr" inputMode="numeric" required defaultValue="30" className="w-28" />
        </Field>
        <Field label={t.reason}>
          <Textarea name="reason" required minLength={5} maxLength={1000} className="min-h-20" />
        </Field>
        <Feedback state={state} />
        <div><SubmitButton pending={pending} size="sm" variant="outline" icon="send">{t.request}</SubmitButton></div>
      </form>
    </details>
  );
}

/** Management decides on a credit sale request: one optional note, approve or reject. */
export function CreditDecisionForm({ locale, id }: { locale: string; id: string }) {
  const t = dict(locale).approvals;
  const [note, setNote] = useState('');
  const [aState, onApprove, aPending] = useFormAction(approveCreditAction, null);
  const [rState, onReject, rPending] = useFormAction(rejectCreditAction, null);
  const done = aState?.ok ?? rState?.ok;
  if (done) return <span className="text-sm text-body">{done}</span>;
  const hidden = <><input type="hidden" name="locale" value={locale} /><input type="hidden" name="id" value={id} /><input type="hidden" name="note" value={note} /></>;
  return (
    <div className="flex min-w-56 flex-col gap-2">
      <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder={t.note} aria-label={t.note} className="h-10 text-sm" />
      <div className="flex flex-wrap gap-2">
        <form onSubmit={onApprove}>{hidden}<SubmitButton size="sm" icon="check" pending={aPending} disabled={rPending}>{t.approve}</SubmitButton></form>
        <form onSubmit={onReject}>{hidden}<SubmitButton size="sm" variant="outline" icon="close" pending={rPending} disabled={aPending}>{t.reject}</SubmitButton></form>
      </div>
      <Feedback state={aState?.error ? aState : rState} />
    </div>
  );
}
