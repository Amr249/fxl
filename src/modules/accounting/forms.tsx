'use client';

import Link from '@/ui/link';
import { useState } from 'react';
import { Alert, Button, Checkbox, Field, FormSection, IconButton, Input, Money, Select, Textarea } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { cancelEntryAction, createVoucherAction, deleteAccountAction, lookupRateAction, periodAction, postEntryAction, saveAccountAction, type FormState } from './actions';
import { dict } from './i18n';
import { ACCOUNT_TYPES, CASH_COUNTRIES, CUR, round2, type AccountRow } from './shared';

export type AccountOption = { id: string; code: string; name: string; type: string; isCash: boolean; currency: string | null };
export type CustomerOption = { code: string; name: string };
type Rates = Record<string, number | null>;

const rateText = (r: number | null | undefined) => (r ? String(Number(r.toFixed(8))) : '');

function CustomerList({ id, customers }: { id: string; customers: CustomerOption[] }) {
  return <datalist id={id}>{customers.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</datalist>;
}

// ---------------------------------------------------------------- chart of accounts
export function AccountForm({ locale, account, parents, defaultType }: { locale: string; account?: AccountRow; parents: AccountOption[]; defaultType?: string }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(saveAccountAction, null);
  const [type, setType] = useState(account?.type ?? defaultType ?? 'asset');
  const [isCash, setIsCash] = useState(account?.isCash ?? false);
  const fe = state?.fieldErrors ?? {};
  const system = !!account?.systemKey;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {account && <input type="hidden" name="id" value={account.id} />}
      {state?.error && <Alert>{state.error}</Alert>}
      {state?.ok && <Alert tone="success">{state.ok}</Alert>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label={t.col.code} hint={t.accounts.codeHint} error={fe.code}>
          <Input name="code" dir="ltr" maxLength={12} defaultValue={account?.code} required aria-invalid={!!fe.code} />
        </Field>
        <Field label={t.accounts.nameAr} error={fe.nameAr}>
          <Input name="nameAr" dir="rtl" maxLength={120} defaultValue={account?.nameAr} required aria-invalid={!!fe.nameAr} />
        </Field>
        <Field label={t.accounts.nameEn} error={fe.nameEn}>
          <Input name="nameEn" dir="ltr" maxLength={120} defaultValue={account?.nameEn} required aria-invalid={!!fe.nameEn} />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t.accounts.type} error={fe.type}>
          {system && <input type="hidden" name="type" value={type} />}
          <Select name={system ? undefined : 'type'} value={type} disabled={system} onChange={(e) => { setType(e.target.value); if (e.target.value !== 'asset') setIsCash(false); }} aria-invalid={!!fe.type}>
            {ACCOUNT_TYPES.map((x) => <option key={x} value={x}>{t.type[x]}</option>)}
          </Select>
        </Field>
        <Field label={t.accounts.parent} optional={t.optional} error={fe.parentId}>
          <Select name="parentId" defaultValue={account?.parentId ?? ''} key={type} aria-invalid={!!fe.parentId}>
            <option value="">{t.accounts.noParent}</option>
            {parents.filter((p) => p.type === type && p.id !== account?.id).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
          </Select>
        </Field>
      </div>
      {type === 'asset' && (
        <Checkbox name="isCash" value="1" checked={isCash} onChange={(e) => setIsCash(e.target.checked)} label={t.accounts.isCash} disabled={account?.systemKey === 'cash_main'} />
      )}
      {account?.systemKey === 'cash_main' && <input type="hidden" name="isCash" value="1" />}
      {isCash && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t.accounts.currency} error={fe.currency}>
            <Select name="currency" defaultValue={account?.currency ?? 'USD'} aria-invalid={!!fe.currency}>{CUR.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
          </Field>
          <Field label={t.accounts.country} error={fe.country}>
            <Select name="country" defaultValue={account?.country ?? 'SA'}>{CASH_COUNTRIES.map((c) => <option key={c} value={c}>{t.country[c]}</option>)}</Select>
          </Field>
        </div>
      )}
      {system ? <input type="hidden" name="active" value="1" /> : <Checkbox name="active" value="1" defaultChecked={account?.active ?? true} label={t.accounts.active} />}
      {fe.active && <span className="text-xs text-accent-text">{fe.active}</span>}
      <div><SubmitButton pending={pending} variant="primary" icon="check">{t.save}</SubmitButton></div>
    </form>
  );
}

export function DeleteAccountForm({ locale, id }: { locale: string; id: string }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(deleteAccountAction, null);
  if (state?.ok) return <Alert tone="success">{state.ok}</Alert>;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={id} />
      {state?.error && <Alert>{state.error}</Alert>}
      <p className="text-sm leading-relaxed text-body">{t.accounts.deleteHint}</p>
      <div><SubmitButton pending={pending} variant="danger" size="sm" icon="close">{t.accounts.delete}</SubmitButton></div>
    </form>
  );
}

// ---------------------------------------------------------------- manual journal entry
type Line = { key: number; accountId: string; side: 'debit' | 'credit'; amount: string; currency: string; rate: string; customerCode: string; note: string };
let seq = 1;
const blank = (side: Line['side']): Line => ({ key: seq++, accountId: '', side, amount: '', currency: 'USD', rate: '1', customerCode: '', note: '' });
const usdOf = (l: Line) => round2((Number(l.amount) || 0) * (l.currency === 'USD' ? 1 : Number(l.rate) || 0));

export function EntryForm({ locale, accounts, customers, today, rates }: { locale: string; accounts: AccountOption[]; customers: CustomerOption[]; today: string; rates: Rates }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(postEntryAction, null);
  const [day, setDay] = useState(today);
  const [lines, setLines] = useState<Line[]>(() => [blank('debit'), blank('credit')]);
  const fe = state?.fieldErrors ?? {};
  const set = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const pickCurrency = async (key: number, currency: string) => {
    set(key, { currency, rate: currency === 'USD' ? '1' : day === today ? rateText(rates[currency]) : '' });
    if (currency !== 'USD' && day !== today) set(key, { rate: rateText(await lookupRateAction(locale, currency, day)) });
  };
  const debit = round2(lines.reduce((a, l) => a + (l.side === 'debit' ? usdOf(l) : 0), 0));
  const credit = round2(lines.reduce((a, l) => a + (l.side === 'credit' ? usdOf(l) : 0), 0));
  const diff = round2(debit - credit);
  const payload = JSON.stringify(lines.filter((l) => l.accountId || l.amount).map(({ accountId, side, amount, currency, rate, customerCode, note }) => ({ accountId, side, amount, currency, rate: currency === 'USD' ? '1' : rate, customerCode, note })));

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="lines" value={payload} />
      {state?.error && <Alert>{state.error}</Alert>}
      {state?.ok && <Alert tone="success">{state.ok} {state.id && <Link className="underline" href={`/${locale}/staff/accounting/journal/${state.id}`}>{t.journal.open}</Link>}</Alert>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label={t.journal.day} error={fe.day}>
          <Input name="day" type="date" dir="ltr" max={today} value={day} onChange={(e) => setDay(e.target.value)} aria-invalid={!!fe.day} />
        </Field>
        <Field label={t.journal.memo} error={fe.memo} className="sm:col-span-2">
          <Input name="memo" maxLength={500} required aria-invalid={!!fe.memo} />
        </Field>
      </div>

      <FormSection title={t.journal.lines}>
        <CustomerList id="acc-customers" customers={customers} />
        <div className="flex flex-col gap-3">
          {lines.map((l) => (
            <div key={l.key} className="grid grid-cols-2 gap-2 rounded-xs bg-bg/60 p-3 lg:grid-cols-12">
              <Select aria-label={t.col.account} value={l.accountId} onChange={(e) => set(l.key, { accountId: e.target.value })} className="col-span-2 bg-white lg:col-span-4">
                <option value="">{t.journal.pickAccount}</option>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
              </Select>
              <Select aria-label={t.journal.side} value={l.side} onChange={(e) => set(l.key, { side: e.target.value as Line['side'] })} className="bg-white lg:col-span-2">
                <option value="debit">{t.col.debit}</option>
                <option value="credit">{t.col.credit}</option>
              </Select>
              <Input aria-label={t.col.amount} placeholder={t.col.amount} type="number" step="0.01" value={l.amount} onChange={(e) => set(l.key, { amount: e.target.value })} className="bg-white lg:col-span-2" />
              <Select aria-label={t.col.currency} value={l.currency} onChange={(e) => pickCurrency(l.key, e.target.value)} className="bg-white lg:col-span-2">
                {CUR.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
              <Input aria-label={t.col.rate} placeholder={t.col.rate} type="number" step="0.00000001" value={l.currency === 'USD' ? '1' : l.rate} disabled={l.currency === 'USD'}
                onChange={(e) => set(l.key, { rate: e.target.value })} className="bg-white lg:col-span-2" />
              <Input aria-label={t.journal.customerCode} placeholder={`${t.journal.customerCode} (${t.optional})`} dir="ltr" list="acc-customers" value={l.customerCode}
                onChange={(e) => set(l.key, { customerCode: e.target.value })} className="col-span-2 bg-white lg:col-span-4" />
              <Input aria-label={t.col.note} placeholder={`${t.col.note} (${t.optional})`} maxLength={300} value={l.note} onChange={(e) => set(l.key, { note: e.target.value })} className="col-span-2 bg-white lg:col-span-5" />
              <div className="col-span-2 flex items-center justify-between gap-2 lg:col-span-3">
                <Money amount={usdOf(l)} currency="USD" className="text-sm text-body" />
                <IconButton type="button" name="close" label={t.journal.removeLine} tone="plain" disabled={lines.length <= 2} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} />
              </div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted">{t.journal.rateHint}</p>
        {fe.lines && <p className="mt-1 text-xs text-accent-text">{fe.lines}</p>}
        <div className="mt-3"><Button type="button" variant="outline" size="sm" icon="plus" onClick={() => setLines((ls) => [...ls, blank(diff > 0 ? 'credit' : 'debit')])}>{t.journal.addLine}</Button></div>
      </FormSection>

      <div className="grid grid-cols-1 gap-2 rounded-xs bg-bg p-4 text-sm sm:grid-cols-3">
        <p className="flex justify-between gap-3 sm:flex-col"><span className="text-muted">{t.journal.totalDebit}</span><Money amount={debit} currency="USD" className="text-ink" /></p>
        <p className="flex justify-between gap-3 sm:flex-col"><span className="text-muted">{t.journal.totalCredit}</span><Money amount={credit} currency="USD" className="text-ink" /></p>
        <p className="flex justify-between gap-3 sm:flex-col">
          <span className="text-muted">{t.journal.difference}</span>
          {diff === 0 && debit > 0 ? <span className="text-success">{t.journal.balanced}</span> : <Money amount={Math.abs(diff)} currency="USD" className="text-accent-text" />}
        </p>
      </div>
      <div><SubmitButton pending={pending} variant="primary" icon="check">{t.journal.post}</SubmitButton></div>
    </form>
  );
}

export function CancelEntryForm({ locale, entryId, today, minDay }: { locale: string; entryId: string; today: string; minDay: string }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(cancelEntryAction, null);
  const fe = state?.fieldErrors ?? {};
  if (state?.ok) return <Alert tone="success">{state.ok} {state.id && <Link className="underline" href={`/${locale}/staff/accounting/journal/${state.id}`}>{t.journal.open}</Link>}</Alert>;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="entryId" value={entryId} />
      {state?.error && <Alert>{state.error}</Alert>}
      <p className="text-sm leading-relaxed text-body">{t.journal.cancelSub}</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label={t.journal.cancelDay} error={fe.day}>
          <Input name="day" type="date" dir="ltr" min={minDay} max={today} defaultValue={today} aria-invalid={!!fe.day} />
        </Field>
        <Field label={t.journal.reason} error={fe.reason} className="sm:col-span-2">
          <Input name="reason" maxLength={300} required aria-invalid={!!fe.reason} />
        </Field>
      </div>
      <div><SubmitButton pending={pending} variant="danger" icon="close">{t.journal.cancelBtn}</SubmitButton></div>
    </form>
  );
}

// ---------------------------------------------------------------- vouchers
export function VoucherForm({ locale, kind, accounts, customers, today, rates }: {
  locale: string; kind: 'receipt' | 'payment'; accounts: AccountOption[]; customers: CustomerOption[]; today: string; rates: Rates;
}) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(createVoucherAction, null);
  const cashAccounts = accounts.filter((a) => a.isCash);
  const [cashId, setCashId] = useState(cashAccounts[0]?.id ?? '');
  const [currency, setCurrency] = useState(cashAccounts[0]?.currency ?? 'USD');
  const [day, setDay] = useState(today);
  const [rate, setRate] = useState(() => rateText(rates[cashAccounts[0]?.currency ?? 'USD'] ?? null));
  const [amount, setAmount] = useState('');
  const fe = state?.fieldErrors ?? {};
  const loadRate = async (cur: string, d: string) => {
    if (cur === 'USD') return setRate('1');
    setRate(d === today ? rateText(rates[cur]) : rateText(await lookupRateAction(locale, cur, d)));
  };
  const usd = round2((Number(amount) || 0) * (currency === 'USD' ? 1 : Number(rate) || 0));

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="kind" value={kind} />
      {state?.error && <Alert>{state.error}</Alert>}
      {state?.ok && <Alert tone="success">{state.ok} {state.id && <Link className="underline" href={`/${locale}/staff/accounting/vouchers/${state.id}/print`} target="_blank">{t.vouchers.printOne}</Link>}</Alert>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t.col.cashAccount} error={fe.cashAccountId}>
          <Select name="cashAccountId" value={cashId} aria-invalid={!!fe.cashAccountId} onChange={(e) => {
            setCashId(e.target.value);
            const cur = cashAccounts.find((a) => a.id === e.target.value)?.currency ?? 'USD';
            setCurrency(cur);
            void loadRate(cur, day);
          }}>
            {cashAccounts.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name} ({a.currency ?? 'USD'})</option>)}
          </Select>
        </Field>
        <Field label={t.col.counterAccount} hint={t.vouchers.counterHint} error={fe.counterAccountId}>
          <Select name="counterAccountId" defaultValue="" aria-invalid={!!fe.counterAccountId}>
            <option value="">{t.journal.pickAccount}</option>
            {accounts.filter((a) => a.id !== cashId).map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
          </Select>
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <Field label={t.vouchers.day} error={fe.day}>
          <Input name="day" type="date" dir="ltr" max={today} value={day} aria-invalid={!!fe.day} onChange={(e) => { setDay(e.target.value); void loadRate(currency, e.target.value); }} />
        </Field>
        <Field label={t.col.amount} error={fe.amount}>
          <Input name="amount" type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!fe.amount} />
        </Field>
        <Field label={t.col.currency} error={fe.currency}>
          <Select name="currency" value={currency} onChange={(e) => { setCurrency(e.target.value); void loadRate(e.target.value, day); }}>{CUR.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
        </Field>
        <Field label={t.col.rate} error={fe.rate}>
          <Input name="rate" type="number" step="0.00000001" value={currency === 'USD' ? '1' : rate} readOnly={currency === 'USD'} onChange={(e) => setRate(e.target.value)} aria-invalid={!!fe.rate} />
        </Field>
      </div>
      <p className="text-sm text-body">{t.vouchers.valueUsd}: <Money amount={usd} currency="USD" className="text-ink" /> <span className="text-xs text-muted">· {t.journal.rateHint}</span></p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={kind === 'receipt' ? t.vouchers.partyIn : t.vouchers.partyOut} optional={t.optional}>
          <Input name="party" maxLength={200} />
        </Field>
        <Field label={t.journal.customerCode} optional={t.optional} hint={t.journal.customerHint} error={fe.customerCode}>
          <Input name="customerCode" dir="ltr" list="voucher-customers" maxLength={40} aria-invalid={!!fe.customerCode} />
          <CustomerList id="voucher-customers" customers={customers} />
        </Field>
      </div>
      <Field label={t.vouchers.description} error={fe.description}>
        <Textarea name="description" maxLength={500} required className="min-h-20" aria-invalid={!!fe.description} />
      </Field>
      <div><SubmitButton pending={pending} variant="primary" icon="check">{t.vouchers.save}</SubmitButton></div>
    </form>
  );
}

// ---------------------------------------------------------------- period closing
export function PeriodButton({ locale, month, op }: { locale: string; month: string; op: 'close' | 'reopen' }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(periodAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col items-start gap-2" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="month" value={month} />
      <input type="hidden" name="op" value={op} />
      <SubmitButton pending={pending} variant={op === 'close' ? 'primary' : 'outline'} size="sm" icon={op === 'close' ? 'lock' : false}>{op === 'close' ? t.periods.closeBtn : t.periods.reopenBtn}</SubmitButton>
      {state?.error && <span className="max-w-xs text-xs leading-relaxed text-accent-text">{state.error}</span>}
      {state?.ok && <span className="text-xs text-success">{state.ok}</span>}
    </form>
  );
}
