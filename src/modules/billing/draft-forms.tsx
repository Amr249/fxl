'use client';

import { useState } from 'react';
import { fill } from '@/lib/i18n';
import { Alert, Button, Field, FormSection, IconButton, Input, Money, Select, Textarea } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { dict } from './i18n';
import { INVOICE_CURRENCIES, INVOICE_KINDS } from './kinds';
import { approveDraftAction, createDraftsNowAction, discardDraftAction, saveShippingDefaultsAction, sendInvoiceAction, updateDraftAction, withdrawApprovalAction, type FormState } from './staff-actions';

type Line = { key: number; labelAr: string; labelEn: string; qty: string; unitPrice: string };
type DraftLine = { labelAr: string; labelEn: string; qty: string; unitPrice: string };

/** Staff: edit an invoice before it is approved (lines, currency, kind, note). */
export function DraftForm({ locale, invoiceId, currency: cur0, kind, notes, lines: initial }: { locale: string; invoiceId: string; currency: string; kind: string; notes: string | null; lines: DraftLine[] }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(updateDraftAction, null);
  const [lines, setLines] = useState<Line[]>(() => (initial.length ? initial : [{ labelAr: '', labelEn: '', qty: '1', unitPrice: '' }]).map((l, i) => ({ ...l, key: i + 1 })));
  const [next, setNext] = useState(initial.length + 2);
  const [currency, setCurrency] = useState(cur0);
  const fe = state?.fieldErrors ?? {};
  const set = (key: number, k: keyof DraftLine, v: string) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, [k]: v } : l)));
  const add = () => { setLines((ls) => [...ls, { key: next, labelAr: '', labelEn: '', qty: '1', unitPrice: '' }]); setNext((n) => n + 1); };
  const total = lines.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.unitPrice) || 0), 0);
  const payload = JSON.stringify(lines.map(({ labelAr, labelEn, qty, unitPrice }) => ({ labelAr, labelEn, qty, unitPrice })));
  const currencies = (INVOICE_CURRENCIES as readonly string[]).includes(cur0) ? INVOICE_CURRENCIES : [cur0, ...INVOICE_CURRENCIES];

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <input type="hidden" name="lines" value={payload} />
      {state?.error && <Alert>{state.error}</Alert>}
      {state?.ok && <Alert tone="success">{state.ok}</Alert>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t.staff.currency}>
          <Select name="currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </Field>
        <Field label={t.fin.kind}>
          <Select name="kind" defaultValue={kind}>
            {INVOICE_KINDS.map((k) => <option key={k} value={k}>{t.kind[k]}</option>)}
          </Select>
        </Field>
      </div>
      <FormSection title={t.lines}>
        {fe.lines && <p className="text-xs text-accent-text">{fe.lines}</p>}
        <div className="flex flex-col gap-3">
          {lines.map((l) => (
            <div key={l.key} className="grid grid-cols-2 gap-2 rounded-xs bg-bg p-3 md:grid-cols-[1fr_1fr_100px_130px_40px] md:items-end md:bg-transparent md:p-0">
              <Field label={t.staff.labelAr} className="col-span-2 md:col-span-1"><Input value={l.labelAr} onChange={(e) => set(l.key, 'labelAr', e.target.value)} className="md:bg-bg" /></Field>
              <Field label={t.staff.labelEn} className="col-span-2 md:col-span-1"><Input value={l.labelEn} dir="ltr" onChange={(e) => set(l.key, 'labelEn', e.target.value)} className="md:bg-bg" /></Field>
              <Field label={t.staff.qty}><Input type="number" min="0" step="0.001" value={l.qty} dir="ltr" onChange={(e) => set(l.key, 'qty', e.target.value)} className="md:bg-bg" /></Field>
              <Field label={t.staff.unitPrice}><Input type="number" min="0" step="0.01" value={l.unitPrice} dir="ltr" onChange={(e) => set(l.key, 'unitPrice', e.target.value)} className="md:bg-bg" /></Field>
              <div className="col-span-2 flex justify-end md:col-span-1">
                <IconButton name="close" label={t.staff.removeLine} disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} />
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button type="button" variant="outline" size="sm" icon="plus" onClick={add}>{t.staff.addLine}</Button>
          <p className="text-sm text-body">{t.staff.linesTotal}: <Money amount={total} currency={currency} className="text-ink" /></p>
        </div>
      </FormSection>
      <Field label={t.staff.notes} optional={t.optional}>
        <Textarea name="notes" maxLength={1000} defaultValue={notes ?? ''} />
      </Field>
      <div><SubmitButton pending={pending} variant="primary" icon="check">{t.fin.saveDraft}</SubmitButton></div>
    </form>
  );
}

const STEPS = { approve: approveDraftAction, send: sendInvoiceAction, withdraw: withdrawApprovalAction };

/** One-button step of an invoice: the accountant approves it (or takes that back), staff send it to the customer. */
export function InvoiceStepForm({ locale, invoiceId, step }: { locale: string; invoiceId: string; step: keyof typeof STEPS }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(STEPS[step], null);
  if (state?.ok) return <Alert tone="success">{state.ok}</Alert>;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="invoiceId" value={invoiceId} />
      {state?.error && <Alert>{state.error}</Alert>}
      <div>
        {step === 'withdraw' ? <SubmitButton pending={pending} variant="outline" size="sm" icon="close">{t.fin.withdrawBtn}</SubmitButton>
          : <SubmitButton pending={pending} variant="accent" icon={step === 'send' ? 'send' : 'check'}>{step === 'send' ? t.fin.sendBtn : t.fin.approveBtn}</SubmitButton>}
      </div>
    </form>
  );
}

/** Staff: delete an invoice the customer never saw, after a second click to confirm. */
export function DiscardDraftForm({ locale, invoiceId }: { locale: string; invoiceId: string }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(discardDraftAction, null);
  const [sure, setSure] = useState(false);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="invoiceId" value={invoiceId} />
      {state?.error && <Alert>{state.error}</Alert>}
      {sure ? (
        <div className="flex flex-wrap gap-2">
          <SubmitButton pending={pending} variant="danger" size="sm" icon="close">{t.fin.discardConfirm}</SubmitButton>
          <Button type="button" variant="outline" size="sm" icon={false} onClick={() => setSure(false)}>{t.fin.cancel}</Button>
        </div>
      ) : (
        <div><Button type="button" variant="outline" size="sm" icon="close" onClick={() => setSure(true)}>{t.fin.discardBtn}</Button></div>
      )}
    </form>
  );
}

/** Accountant: run the pre-arrival shipping drafts job now. */
export function CreateDraftsForm({ locale, days }: { locale: string; days: number }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(createDraftsNowAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <p className="text-sm leading-relaxed text-body">{fill(t.fin.preSub, { n: days })}</p>
      {state?.error && <Alert>{state.error}</Alert>}
      {state?.ok && <Alert tone="success">{state.ok}</Alert>}
      <div><SubmitButton pending={pending} variant="primary" icon="invoice">{t.fin.runNow}</SubmitButton></div>
    </form>
  );
}

/** Accountant: default price per CBM and currency for the shipping drafts. */
export function ShippingDefaultsForm({ locale, pricePerCbm, currency }: { locale: string; pricePerCbm: number; currency: string }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(saveShippingDefaultsAction, null);
  const fe = state?.fieldErrors ?? {};
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {state?.error && <Alert>{state.error}</Alert>}
      {state?.ok && <Alert tone="success">{state.ok}</Alert>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t.fin.pricePerCbm} hint={t.fin.priceHint} error={fe.pricePerCbm}>
          <Input name="pricePerCbm" type="number" inputMode="decimal" min="0" step="0.01" defaultValue={pricePerCbm.toFixed(2)} dir="ltr" aria-invalid={!!fe.pricePerCbm} />
        </Field>
        <Field label={t.fin.defCurrency}>
          <Select name="currency" defaultValue={currency}>
            {INVOICE_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </Field>
      </div>
      <div><SubmitButton pending={pending} variant="outline" size="sm" icon="check">{t.fin.saveDefaults}</SubmitButton></div>
    </form>
  );
}
