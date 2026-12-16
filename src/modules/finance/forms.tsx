'use client';

import { useState } from 'react';
import { Alert, Field, Input, Select, Textarea } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { FileUpload, type Uploaded } from '@/ui/upload';
import {
  acceptMismatchAction, addCostAction, cancelEntryAction, createTransferAction, decideExpenseAction, deleteEntryAction, deleteTransferAction,
  receiveTransferAction, reviewProfitAction, saveCategoryAction, saveEntryAction, setRateAction, toggleCategoryAction, undoProfitReviewAction, type FormState,
} from './actions';
import { dict, type ModDict } from './i18n';
import { BASE_CURRENCY, COST_TYPES, KINDS, MONEY_CURRENCIES, type Kind } from './rules';

export type AccountOpt = { id: string; code: string; nameAr: string; nameEn: string; currency?: string | null; type?: string };
export type CategoryOpt = { id: number; kind: string; nameAr: string; nameEn: string; active: boolean };
/** Currency → dollars per unit today; null when the accountant has not entered a rate yet. */
export type Rates = Record<string, number | null>;

const RECEIPT_TYPES = '.pdf,.jpg,.jpeg,.png,.webp,.heic';
const accLabel = (a: AccountOpt, locale: string) => `${a.code} · ${locale !== 'ar' ? a.nameEn : a.nameAr}${a.currency ? ` (${a.currency})` : ''}`;
const trim = (n: number) => String(Number(n.toFixed(8)));

function Notes({ state }: { state: FormState }) {
  return <>{state?.error && <Alert>{state.error}</Alert>}{state?.ok && <Alert tone="success">{state.ok}</Alert>}</>;
}

/**
 * Day, amount, currency and rate. The rate box shows today's rate; it is only sent when the accountant types one
 * (or when the document already has its own), so a back-dated document gets the rate of its own day on the server.
 */
function MoneyFields({ t, rates, fe, dayName = 'day', dayLabel, amountLabel, init }: {
  t: ModDict; rates: Rates; fe: Record<string, string>; dayName?: string; dayLabel?: string; amountLabel?: string;
  init: { day: string; amount?: string; currency?: string; rate?: string };
}) {
  const [currency, setCurrency] = useState(init.currency ?? BASE_CURRENCY);
  const [amount, setAmount] = useState(init.amount ?? '');
  const [typed, setTyped] = useState<string | null>(init.rate ?? null); // null = not typed: the server picks the rate of the day
  const known = rates[currency] ?? null;
  const shown = typed ?? (known === null ? '' : trim(known));
  const usd = Number(amount) * (currency === BASE_CURRENCY ? 1 : Number(shown));
  const pick = (c: string) => { setCurrency(c); setTyped(null); };
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Field label={dayLabel ?? t.day} error={fe[dayName]}>
        <Input name={dayName} type="date" defaultValue={init.day} dir="ltr" required aria-invalid={!!fe[dayName]} />
      </Field>
      <Field label={amountLabel ?? t.amount} error={fe.amount}>
        <Input name="amount" type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required aria-invalid={!!fe.amount} />
      </Field>
      <Field label={t.currency} error={fe.currency}>
        <Select name="currency" value={currency} onChange={(e) => pick(e.target.value)}>
          {MONEY_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </Select>
      </Field>
      {currency !== BASE_CURRENCY && (
        <Field label={t.rate} error={fe.rate} hint={known === null ? t.rateMissingHint : t.rateHint}>
          <Input name={typed !== null ? 'rate' : undefined} type="number" step="0.00000001" value={shown} onChange={(e) => setTyped(e.target.value)} required={known === null} aria-invalid={!!fe.rate} />
        </Field>
      )}
      {usd > 0 && currency !== BASE_CURRENCY && (
        <p className="text-sm text-body sm:col-span-2 lg:col-span-4">{t.valueUsd}: <bdi dir="ltr" className="text-ink tabular-nums">{usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD</bdi></p>
      )}
    </div>
  );
}

function AccountSelect({ t, locale, accounts, name = 'cashAccountId', label, error, defaultValue, required, empty }: {
  t: ModDict; locale: string; accounts: AccountOpt[]; name?: string; label: string; error?: string; defaultValue?: string | null; required?: boolean; empty?: string;
}) {
  return (
    <Field label={label} error={error} optional={required ? undefined : t.optional}>
      <Select name={name} defaultValue={defaultValue ?? ''} required={required} aria-invalid={!!error}>
        <option value="">{empty ?? t.entries.noAccount}</option>
        {accounts.map((a) => <option key={a.id} value={a.id}>{accLabel(a, locale)}</option>)}
      </Select>
    </Field>
  );
}

function Receipt({ t, locale, initial }: { t: ModDict; locale: string; initial?: Uploaded[] }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm text-ink">{t.receipt} <span className="text-muted">({t.optional})</span></span>
      <FileUpload name="receipt" kind="receipt" internal locale={locale} multiple={false} accept={RECEIPT_TYPES} initial={initial} compact />
    </div>
  );
}

// ------------------------------------------------------------------ exchange rates

export function RateForm({ locale, today, currencies }: { locale: string; today: string; currencies: string[] }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(setRateAction, null);
  const [currency, setCurrency] = useState(currencies[0]);
  const [rate, setRate] = useState('');
  const fe = state?.fieldErrors ?? {};
  const inv = Number(rate) > 0 ? (1 / Number(rate)).toLocaleString('en-US', { maximumFractionDigits: 4 }) : null;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <Notes state={state} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label={t.day} error={fe.day}><Input name="day" type="date" defaultValue={today} max={today} dir="ltr" aria-invalid={!!fe.day} /></Field>
        <Field label={t.currency} error={fe.currency}>
          <Select name="currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>{currencies.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
        </Field>
        <Field label={t.rates.perUnit.replace('{c}', currency)} error={fe.rate} hint={inv ? t.rates.inverse.replace('{n}', inv).replace('{c}', currency) : t.rateHint}>
          <Input name="rate" type="number" step="0.00000001" value={rate} onChange={(e) => setRate(e.target.value)} aria-invalid={!!fe.rate} />
        </Field>
      </div>
      <div><SubmitButton pending={pending} icon="check">{t.save}</SubmitButton></div>
    </form>
  );
}

// ------------------------------------------------------------------ revenues and expenses

export type EntryInit = { id: string; categoryId: number | null; day: string; amount: string; currency: string; rate: string; cashAccountId: string | null; party: string | null; description: string; receipt?: Uploaded[] };

export function EntryForm({ locale, kind, categories, accounts, rates, today, entry }: {
  locale: string; kind: Kind; categories: CategoryOpt[]; accounts: AccountOpt[]; rates: Rates; today: string; entry?: EntryInit;
}) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(saveEntryAction, null);
  const fe = state?.fieldErrors ?? {};
  const cats = categories.filter((c) => c.kind === kind && (c.active || c.id === entry?.categoryId));
  const expense = kind === 'expense';
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="kind" value={kind} />
      {entry && <input type="hidden" name="id" value={entry.id} />}
      <Notes state={state} />
      <MoneyFields t={t} rates={rates} fe={fe} init={entry ? { day: entry.day, amount: entry.amount, currency: entry.currency, rate: entry.currency === BASE_CURRENCY ? undefined : trim(Number(entry.rate)) } : { day: today }} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label={t.entries.category} error={fe.categoryId}>
          <Select name="categoryId" defaultValue={entry?.categoryId ?? ''} aria-invalid={!!fe.categoryId}>
            <option value="">{t.entries.noCategory}</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{locale !== 'ar' ? c.nameEn : c.nameAr}</option>)}
          </Select>
        </Field>
        <AccountSelect t={t} locale={locale} accounts={accounts} label={expense ? t.entries.paidFrom : t.entries.receivedInto} error={fe.cashAccountId} defaultValue={entry?.cashAccountId} />
        <Field label={expense ? t.entries.partyPaid : t.entries.partyFrom} optional={t.optional}><Input name="party" maxLength={200} defaultValue={entry?.party ?? ''} /></Field>
      </div>
      <Field label={t.description} error={fe.description}><Textarea name="description" maxLength={1000} defaultValue={entry?.description ?? ''} required className="min-h-20" aria-invalid={!!fe.description} /></Field>
      <Receipt t={t} locale={locale} initial={entry?.receipt} />
      <div><SubmitButton pending={pending} icon="check">{t.save}</SubmitButton></div>
    </form>
  );
}

export function DeleteEntryForm({ locale, id }: { locale: string; id: string }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(deleteEntryAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <input type="hidden" name="locale" value={locale} /><input type="hidden" name="id" value={id} />
      {state?.error && <Alert>{state.error}</Alert>}
      <div><SubmitButton pending={pending} variant="danger" size="sm" icon="close">{t.entries.deleteConfirm}</SubmitButton></div>
    </form>
  );
}

export function CancelEntryForm({ locale, id }: { locale: string; id: string }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(cancelEntryAction, null);
  if (state?.ok) return <Alert tone="success">{state.ok}</Alert>;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" noValidate>
      <input type="hidden" name="locale" value={locale} /><input type="hidden" name="id" value={id} />
      {state?.error && <Alert>{state.error}</Alert>}
      <Field label={t.entries.cancelReason} error={state?.fieldErrors?.note}><Input name="note" maxLength={1000} required /></Field>
      <div><SubmitButton pending={pending} variant="danger" size="sm" icon="close">{t.entries.cancelDo}</SubmitButton></div>
    </form>
  );
}

/** Management: approve, or refuse with a note. */
export function ExpenseDecisionForm({ locale, id }: { locale: string; id: string }) {
  const t = dict(locale).approvals;
  const [note, setNote] = useState('');
  const [state, onSubmit, pending] = useFormAction<FormState>(decideExpenseAction, null);
  if (state?.ok) return <span className="text-sm text-body">{state.ok}</span>;
  return (
    <form onSubmit={onSubmit} className="flex min-w-56 flex-col gap-2">
      <input type="hidden" name="locale" value={locale} /><input type="hidden" name="id" value={id} />
      <Input name="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder={t.note} aria-label={t.note} className="h-10 text-sm" />
      <div className="flex flex-wrap gap-2">
        <SubmitButton name="decision" value="approve" size="sm" icon="check" pending={pending}>{t.approve}</SubmitButton>
        <SubmitButton name="decision" value="reject" size="sm" variant="outline" icon="close" pending={pending}>{t.reject}</SubmitButton>
      </div>
      {state?.error && <span className="text-xs text-accent-text">{state.error}</span>}
    </form>
  );
}

// ------------------------------------------------------------------ categories

function CategoryFields({ t, locale, kind, accounts, fe, init }: { t: ModDict; locale: string; kind: string; accounts: AccountOpt[]; fe: Record<string, string>; init?: { nameAr: string; nameEn: string; accountId: string | null } }) {
  return (
    <>
      <Field label={t.categories.nameAr} error={fe.nameAr}><Input name="nameAr" maxLength={120} defaultValue={init?.nameAr} dir="rtl" required aria-invalid={!!fe.nameAr} /></Field>
      <Field label={t.categories.nameEn} error={fe.nameEn}><Input name="nameEn" maxLength={120} defaultValue={init?.nameEn} dir="ltr" required aria-invalid={!!fe.nameEn} /></Field>
      <Field label={t.categories.linkedAccount} error={fe.accountId} optional={t.optional}>
        <Select name="accountId" defaultValue={init?.accountId ?? ''} aria-invalid={!!fe.accountId}>
          <option value="">{t.categories.noAccount}</option>
          {accounts.filter((a) => a.type === kind).map((a) => <option key={a.id} value={a.id}>{accLabel(a, locale)}</option>)}
        </Select>
      </Field>
    </>
  );
}

export function CategoryAddForm({ locale, accounts }: { locale: string; accounts: AccountOpt[] }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(saveCategoryAction, null);
  const [kind, setKind] = useState<string>('expense');
  const fe = state?.fieldErrors ?? {};
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <Notes state={state} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t.entries.kind}>
          <Select name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map((k) => <option key={k} value={k}>{t.kind[k]}</option>)}</Select>
        </Field>
        <CategoryFields key={kind} t={t} locale={locale} kind={kind} accounts={accounts} fe={fe} />
      </div>
      <div><SubmitButton pending={pending} icon="plus">{t.add}</SubmitButton></div>
    </form>
  );
}

/** One category: rename, link to an account, switch on or off. */
export function CategoryEditForm({ locale, accounts, category }: { locale: string; accounts: AccountOpt[]; category: CategoryOpt & { accountId: string | null } }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(saveCategoryAction, null);
  const [tState, onToggle, tPending] = useFormAction<FormState>(toggleCategoryAction, null);
  const fe = state?.fieldErrors ?? {};
  const formId = `cat-${category.id}`;
  return (
    <div className={`flex flex-col gap-3 rounded-xs bg-bg p-4 ${category.active ? '' : 'opacity-70'}`}>
      <form id={formId} onSubmit={onSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-3" noValidate>
        <input type="hidden" name="locale" value={locale} /><input type="hidden" name="id" value={category.id} /><input type="hidden" name="kind" value={category.kind} />
        <CategoryFields t={t} locale={locale} kind={category.kind} accounts={accounts} fe={fe} init={category} />
      </form>
      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton form={formId} pending={pending} size="sm" icon="check">{t.save}</SubmitButton>
        <form onSubmit={onToggle}>
          <input type="hidden" name="locale" value={locale} /><input type="hidden" name="id" value={category.id} /><input type="hidden" name="active" value={category.active ? '0' : '1'} />
          <SubmitButton pending={tPending} size="sm" variant="outline" icon={false}>{category.active ? t.categories.deactivate : t.categories.activate}</SubmitButton>
        </form>
        {!category.active && <span className="text-xs text-muted">{t.categories.inactive}</span>}
        {(state?.error ?? tState?.error) && <span className="text-xs text-accent-text">{state?.error ?? tState?.error}</span>}
        {state?.ok && <span className="text-xs text-body">{state.ok}</span>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ operation costs

export function CostForm({ locale, containers, accounts, rates, today, containerId }: {
  locale: string; containers: { id: string; number: string; carrier: string | null }[]; accounts: AccountOpt[]; rates: Rates; today: string; containerId?: string;
}) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(addCostAction, null);
  const [target, setTarget] = useState<'container' | 'order'>('container');
  const fe = state?.fieldErrors ?? {};
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <Notes state={state} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label={t.costs.target}>
          <Select name="target" value={target} onChange={(e) => setTarget(e.target.value === 'order' ? 'order' : 'container')}>
            <option value="container">{t.costs.targetContainer}</option><option value="order">{t.costs.targetOrder}</option>
          </Select>
        </Field>
        {target === 'container' ? (
          <Field label={t.costs.container} error={fe.containerId}>
            <Select name="containerId" defaultValue={containerId ?? ''} required dir="ltr" aria-invalid={!!fe.containerId}>
              <option value="">{t.costs.pickContainer}</option>
              {containers.map((c) => <option key={c.id} value={c.id}>{c.number}{c.carrier ? ` · ${c.carrier}` : ''}</option>)}
            </Select>
          </Field>
        ) : (
          <Field label={t.costs.orderNo} hint={t.costs.orderHint} error={fe.orderNo}><Input name="orderNo" dir="ltr" maxLength={40} required aria-invalid={!!fe.orderNo} /></Field>
        )}
        <Field label={t.costs.type} error={fe.costType}>
          <Select name="costType" defaultValue="line">{COST_TYPES.map((c) => <option key={c} value={c}>{t.costType[c]}</option>)}</Select>
        </Field>
      </div>
      <MoneyFields t={t} rates={rates} fe={fe} init={{ day: today }} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AccountSelect t={t} locale={locale} accounts={accounts} label={t.entries.paidFrom} error={fe.cashAccountId} />
        <Field label={t.entries.partyPaid} optional={t.optional}><Input name="party" maxLength={200} /></Field>
      </div>
      <Field label={t.description} error={fe.description}><Textarea name="description" maxLength={1000} required className="min-h-20" aria-invalid={!!fe.description} /></Field>
      <Receipt t={t} locale={locale} />
      <div><SubmitButton pending={pending} icon="check">{t.save}</SubmitButton></div>
    </form>
  );
}

// ------------------------------------------------------------------ transfers

export function TransferForm({ locale, accounts, rates, today }: { locale: string; accounts: AccountOpt[]; rates: Rates; today: string }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(createTransferAction, null);
  const fe = state?.fieldErrors ?? {};
  if (accounts.length < 2) return <Alert tone="info">{t.transfers.noCashAccounts}</Alert>;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <Notes state={state} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AccountSelect t={t} locale={locale} accounts={accounts} name="fromAccountId" label={t.transfers.fromAccount} error={fe.fromAccountId} required empty={t.transfers.pick} />
        <AccountSelect t={t} locale={locale} accounts={accounts} name="toAccountId" label={t.transfers.toAccount} error={fe.toAccountId} required empty={t.transfers.pick} />
      </div>
      <MoneyFields t={t} rates={rates} fe={fe} dayName="sentOn" dayLabel={t.transfers.sentOn} amountLabel={t.transfers.sentAmount} init={{ day: today }} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t.transfers.reference} optional={t.optional}><Input name="reference" maxLength={120} dir="ltr" /></Field>
        <Field label={t.note} optional={t.optional}><Input name="note" maxLength={1000} /></Field>
      </div>
      <Receipt t={t} locale={locale} />
      <div><SubmitButton pending={pending} icon="check">{t.save}</SubmitButton></div>
    </form>
  );
}

/** What arrived: first time, or a correction of a mismatch. */
export function ReceiveTransferForm({ locale, id, rates, today, init }: { locale: string; id: string; rates: Rates; today: string; init: { day?: string; amount?: string; currency: string; rate?: string } }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(receiveTransferAction, null);
  const fe = state?.fieldErrors ?? {};
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} /><input type="hidden" name="id" value={id} />
      <Notes state={state} />
      <MoneyFields t={t} rates={rates} fe={fe} dayName="receivedOn" dayLabel={t.transfers.receivedOn} amountLabel={t.transfers.receivedAmount}
        init={{ day: init.day ?? today, amount: init.amount, currency: init.currency, rate: init.rate && init.currency !== BASE_CURRENCY ? trim(Number(init.rate)) : undefined }} />
      <div><SubmitButton pending={pending} icon="check">{t.save}</SubmitButton></div>
    </form>
  );
}

export function AcceptMismatchForm({ locale, id }: { locale: string; id: string }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(acceptMismatchAction, null);
  if (state?.ok) return <Alert tone="success">{state.ok}</Alert>;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" noValidate>
      <input type="hidden" name="locale" value={locale} /><input type="hidden" name="id" value={id} />
      {state?.error && <Alert>{state.error}</Alert>}
      <Field label={t.transfers.acceptNote} error={state?.fieldErrors?.note}><Input name="note" maxLength={1000} required /></Field>
      <div><SubmitButton pending={pending} variant="outline" size="sm" icon="check">{t.transfers.accept}</SubmitButton></div>
    </form>
  );
}

export function DeleteTransferForm({ locale, id }: { locale: string; id: string }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(deleteTransferAction, null);
  if (state?.ok) return <Alert tone="success">{state.ok}</Alert>;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2">
      <input type="hidden" name="locale" value={locale} /><input type="hidden" name="id" value={id} />
      {state?.error && <Alert>{state.error}</Alert>}
      <div><SubmitButton pending={pending} variant="danger" size="sm" icon="close">{t.transfers.deleteSent}</SubmitButton></div>
    </form>
  );
}

// ------------------------------------------------------------------ review of an operation's profit

/** Mark the profit of an order as reviewed; `again` when the figures changed after an earlier review. */
export function ProfitReviewForm({ locale, orderId, again }: { locale: string; orderId: string; again?: boolean }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(reviewProfitAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" noValidate>
      <input type="hidden" name="locale" value={locale} /><input type="hidden" name="orderId" value={orderId} />
      {state?.error && <Alert>{state.error}</Alert>}
      <Field label={t.profit.reviewNote} optional={t.optional}><Textarea name="note" maxLength={1000} className="min-h-20" /></Field>
      <div><SubmitButton pending={pending} size="sm" icon="check">{again ? t.profit.reviewAgain : t.profit.reviewDo}</SubmitButton></div>
    </form>
  );
}

export function UndoProfitReviewForm({ locale, orderId }: { locale: string; orderId: string }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(undoProfitReviewAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2">
      <input type="hidden" name="locale" value={locale} /><input type="hidden" name="orderId" value={orderId} />
      {state?.error && <Alert>{state.error}</Alert>}
      <div><SubmitButton pending={pending} variant="outline" size="sm" icon="close">{t.profit.reviewUndo}</SubmitButton></div>
    </form>
  );
}
