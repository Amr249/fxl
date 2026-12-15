'use client';

import { useState } from 'react';
import { fill } from '@/lib/i18n';
import { Alert, Button, Field, FormSection, IconButton, Input, Money, Select, Textarea } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { FileUpload } from '@/ui/upload';
import { Group, PickChoice } from '@/modules/orders/form-bits';
import { dict } from './i18n';
import { INVOICE_KINDS } from './kinds';
import { submitTransferAction } from './actions';
import { newInvoiceAction, recordPaymentAction, reviewTransferAction, saveWaybillAction, voidInvoiceAction, type FormState } from './staff-actions';
import { WAYBILL_GROUPS, type Waybill, type WaybillGroup } from './waybill-fields';

const today = () => new Date().toISOString().slice(0, 10);

type Wallet = { method: string; name: string; qr: string };

/** Customer: choose FXL's bank account or a wallet code, then upload the receipt. */
export function PayOptions({ locale, invoice, balance, bank, wallets }: {
  locale: string; invoice: { id: string; orderId: string; invoiceNo: string; currency: string }; balance: number;
  bank: { text: string; sample: boolean }; wallets: Wallet[];
}) {
  const t = dict(locale);
  const [method, setMethod] = useState('bank_transfer');
  const w = wallets.find((x) => x.method === method);
  const box = 'flex flex-col gap-2 rounded-xs bg-bg p-4';
  return (
    <div className="flex flex-col gap-5">
      <Group label={t.payWith}>
        <PickChoice name="payWith" value={method} onPick={setMethod} options={[
          { value: 'bank_transfer', label: t.payBank, icon: 'card' },
          ...wallets.map((o) => ({ value: o.method, label: o.name, icon: 'phone' as const })),
        ]} />
      </Group>
      {w ? (
        <>
          <p className="text-sm leading-relaxed text-body">{fill(t.walletSub, { w: w.name })}</p>
          <div className={box}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a static payment code, shown as it is */}
            <img src={w.qr} alt={fill(t.walletQr, { w: w.name })} width={472} height={505} className="mx-auto w-full max-w-64 rounded-xs bg-white" />
            {invoice.currency !== 'CNY' && <p className="text-xs leading-relaxed text-warning">{fill(t.walletCny, { w: w.name, c: invoice.currency })}</p>}
            <p className="text-xs text-body">{fill(t.walletRef, { n: invoice.invoiceNo })}</p>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm leading-relaxed text-body">{t.transferSub}</p>
          <div className={box}>
            <span className="text-xs text-muted">{t.bankDetails}</span>
            <p className="text-sm leading-relaxed whitespace-pre-line text-ink" dir="auto">{bank.text}</p>
            {bank.sample && <p className="text-xs text-warning">{t.bankSample}</p>}
            <p className="text-xs text-body">{fill(t.transferRef, { n: invoice.invoiceNo })}</p>
          </div>
        </>
      )}
      <TransferForm locale={locale} invoiceId={invoice.id} orderId={invoice.orderId} balance={balance} method={method} />
    </div>
  );
}

/** Customer: receipt + amount + date → pending payment for staff review. */
function TransferForm({ locale, invoiceId, orderId, balance, method }: { locale: string; invoiceId: string; orderId: string; balance: number; method: string }) {
  const t = dict(locale);
  const wallet = method !== 'bank_transfer';
  const [state, onSubmit, pending] = useFormAction<FormState>(submitTransferAction, null);
  const fe = state?.fieldErrors ?? {};
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <input type="hidden" name="method" value={method} />
      {state?.error && <Alert>{state.error}</Alert>}
      <div className="flex flex-col gap-2">
        <span className="text-sm text-ink">{wallet ? t.walletReceipt : t.receipt}</span>
        <FileUpload name="receipt" kind="receipt" orderId={orderId} locale={locale} multiple={false} accept=".pdf,.jpg,.jpeg,.png,.webp,.heic" />
        {fe.receipt && <span className="text-xs text-accent-text">{fe.receipt}</span>}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={wallet ? t.walletAmount : t.amount} error={fe.amount}>
          <Input name="amount" type="number" inputMode="decimal" step="0.01" min="0.01" max={balance.toFixed(2)} defaultValue={balance.toFixed(2)} dir="ltr" aria-invalid={!!fe.amount} />
        </Field>
        <Field label={wallet ? t.walletDate : t.transferDate} error={fe.transferDate}>
          <Input name="transferDate" type="date" max={today()} defaultValue={today()} dir="ltr" aria-invalid={!!fe.transferDate} />
        </Field>
      </div>
      <div><SubmitButton pending={pending} variant="accent" icon="upload">{t.sendReceipt}</SubmitButton></div>
    </form>
  );
}

type Line = { key: number; labelAr: string; labelEn: string; qty: string; unitPrice: string };
let seq = 1;
const blank = (): Line => ({ key: seq++, labelAr: '', labelEn: '', qty: '1', unitPrice: '' });

/** Staff: a new invoice with a lines editor. `approver`: the accountant or management, whose invoices need no approval. */
export function NewInvoiceForm({ locale, approver, orderNo }: { locale: string; approver: boolean; orderNo?: string }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(newInvoiceAction, null);
  const [lines, setLines] = useState<Line[]>(() => [blank()]);
  const [currency, setCurrency] = useState('USD');
  const fe = state?.fieldErrors ?? {};
  const set = (key: number, k: keyof Line, v: string) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, [k]: v } : l)));
  const subtotal = lines.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.unitPrice) || 0), 0);
  const payload = JSON.stringify(lines.filter((l) => l.labelAr || l.labelEn || l.unitPrice).map(({ labelAr, labelEn, qty, unitPrice }) => ({ labelAr, labelEn, qty, unitPrice })));

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="lines" value={payload} />
      {state?.error && <Alert>{state.error}</Alert>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t.staff.orderNo} hint={t.staff.orderHint} error={fe.orderNo}>
          <Input name="orderNo" defaultValue={orderNo} dir="ltr" required aria-invalid={!!fe.orderNo} />
        </Field>
        <Field label={t.staff.currency}>
          <Select name="currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            <option value="USD">USD</option><option value="CNY">CNY</option><option value="SAR">SAR</option><option value="SDG">SDG</option>
          </Select>
        </Field>
        <Field label={t.fin.kind}>
          <Select name="kind" defaultValue="other">
            {INVOICE_KINDS.map((k) => <option key={k} value={k}>{t.kind[k]}</option>)}
          </Select>
        </Field>
        <Field label={t.staff.dueDays}>
          <Input name="dueDays" type="number" min={0} max={120} defaultValue={7} dir="ltr" />
        </Field>
      </div>
      <FormSection title={t.lines}>
        {fe.lines && <p className="text-xs text-accent-text">{fe.lines}</p>}
        <div className="flex flex-col gap-3">
          {lines.map((l, i) => (
            <div key={l.key} className="grid grid-cols-2 gap-2 rounded-xs bg-bg p-3 md:grid-cols-[1fr_1fr_90px_130px_40px] md:items-end md:bg-transparent md:p-0">
              <Field label={t.staff.labelAr} className="col-span-2 md:col-span-1"><Input value={l.labelAr} onChange={(e) => set(l.key, 'labelAr', e.target.value)} className="md:bg-bg" /></Field>
              <Field label={t.staff.labelEn} className="col-span-2 md:col-span-1"><Input value={l.labelEn} dir="ltr" onChange={(e) => set(l.key, 'labelEn', e.target.value)} className="md:bg-bg" /></Field>
              <Field label={t.staff.qty}><Input type="number" min="0" step="0.001" value={l.qty} dir="ltr" onChange={(e) => set(l.key, 'qty', e.target.value)} className="md:bg-bg" /></Field>
              <Field label={t.staff.unitPrice}><Input type="number" min="0" step="0.01" value={l.unitPrice} dir="ltr" onChange={(e) => set(l.key, 'unitPrice', e.target.value)} className="md:bg-bg" /></Field>
              <div className="col-span-2 flex justify-end md:col-span-1">
                <IconButton name="close" label={t.staff.removeLine} disabled={lines.length === 1 && i === 0} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} />
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button type="button" variant="outline" size="sm" icon="plus" onClick={() => setLines((ls) => [...ls, blank()])}>{t.staff.addLine}</Button>
          <p className="text-sm text-body">{t.staff.linesTotal}: <Money amount={subtotal} currency={currency} className="text-ink" /></p>
        </div>
      </FormSection>
      <Field label={t.staff.notes} optional={t.optional}>
        <Textarea name="notes" maxLength={1000} />
      </Field>
      <div><SubmitButton pending={pending} variant="primary" icon="invoice">{approver ? t.staff.issueApprover : t.staff.issueTeam}</SubmitButton></div>
    </form>
  );
}

/** Staff: void an unpaid invoice with a reason. */
export function VoidForm({ locale, invoiceId }: { locale: string; invoiceId: string }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(voidInvoiceAction, null);
  if (state?.ok) return <Alert tone="success">{state.ok}</Alert>;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="invoiceId" value={invoiceId} />
      {state?.error && <Alert>{state.error}</Alert>}
      <Field label={t.staff.voidReason} error={state?.fieldErrors?.reason}>
        <Textarea name="reason" maxLength={500} required aria-invalid={!!state?.fieldErrors?.reason} className="min-h-20" />
      </Field>
      <div><SubmitButton pending={pending} variant="danger" icon="close">{t.staff.voidBtn}</SubmitButton></div>
    </form>
  );
}

/** Staff: record a payment the customer made outside the portal (bank transfer, cash …). */
export function RecordPaymentForm({ locale, invoiceId, orderId, balance, go }: { locale: string; invoiceId: string; orderId: string; balance: number; go?: boolean }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(recordPaymentAction, null);
  const fe = state?.fieldErrors ?? {};
  if (state?.ok) return <Alert tone="success">{state.ok}</Alert>;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="invoiceId" value={invoiceId} />
      {go && <input type="hidden" name="go" value="payment" />}
      {state?.error && <Alert>{state.error}</Alert>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t.staff.payAmount} error={fe.amount}>
          <Input name="amount" type="number" inputMode="decimal" step="0.01" min="0.01" max={balance.toFixed(2)} defaultValue={balance.toFixed(2)} dir="ltr" aria-invalid={!!fe.amount} />
        </Field>
        <Field label={t.staff.payDate} error={fe.paidAt}>
          <Input name="paidAt" type="date" max={today()} defaultValue={today()} dir="ltr" aria-invalid={!!fe.paidAt} />
        </Field>
      </div>
      <Field label={t.col.method} error={fe.method}>
        <Select name="method" defaultValue="bank_transfer">
          {(['bank_transfer', 'wechat', 'alipay', 'cash', 'other'] as const).map((m) => <option key={m} value={m}>{t.method[m]}</option>)}
        </Select>
      </Field>
      <Field label={t.staff.payNote} optional={t.optional}>
        <Input name="note" maxLength={500} />
      </Field>
      <div className="flex flex-col gap-2">
        <span className="text-sm text-ink">{t.staff.payReceipt} <span className="text-xs text-muted">({t.optional})</span></span>
        <FileUpload name="receipt" kind="receipt" orderId={orderId} locale={locale} multiple={false} accept=".pdf,.jpg,.jpeg,.png,.webp,.heic" />
        {fe.receipt && <span className="text-xs text-accent-text">{fe.receipt}</span>}
      </div>
      <div><SubmitButton pending={pending} variant="primary" icon="check">{t.staff.recordBtn}</SubmitButton></div>
    </form>
  );
}

/** Staff: confirm or reject a pending bank transfer. */
export function ReviewForm({ locale, paymentId, amount }: { locale: string; paymentId: string; amount: string }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(reviewTransferAction, null);
  if (state?.ok) return <Alert tone="success">{state.ok}</Alert>;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="paymentId" value={paymentId} />
      {state?.error && <Alert>{state.error}</Alert>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[180px_1fr]">
        <Field label={t.staff.confirmAmount}>
          <Input name="amount" type="number" step="0.01" min="0.01" defaultValue={Number(amount).toFixed(2)} dir="ltr" />
        </Field>
        <Field label={t.staff.reviewNote} error={state?.fieldErrors?.note}>
          <Input name="note" maxLength={500} aria-invalid={!!state?.fieldErrors?.note} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <SubmitButton pending={pending} name="decision" value="confirm" variant="primary" size="sm" icon="check">{t.staff.confirm}</SubmitButton>
        <SubmitButton pending={pending} name="decision" value="reject" variant="danger" size="sm" icon="close">{t.staff.reject}</SubmitButton>
      </div>
    </form>
  );
}

/** Staff: correct the shipment details on the invoice. Placeholders show the automatic value from the order. */
export function WaybillForm({ locale, invoiceId, auto, overrides }: { locale: string; invoiceId: string; auto: Waybill; overrides: Waybill }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction<FormState>(saveWaybillAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="invoiceId" value={invoiceId} />
      {state?.error && <Alert>{state.error}</Alert>}
      {state?.ok && <Alert tone="success">{state.ok}</Alert>}
      {(Object.keys(WAYBILL_GROUPS) as WaybillGroup[]).map((g) => (
        <FormSection key={g} title={t.wb.groups[g]}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {WAYBILL_GROUPS[g].map((k) => (
              <Field key={k} label={t.wb.f[k]} className={k === 'items' || k.endsWith('Address') ? 'sm:col-span-2' : undefined}>
                <Input name={k} defaultValue={overrides[k] ?? ''} placeholder={auto[k] ? `${auto[k]} (${t.wb.auto})` : '—'} maxLength={300} dir="auto" />
              </Field>
            ))}
          </div>
        </FormSection>
      ))}
      <div><SubmitButton pending={pending} variant="primary" icon="check">{t.wb.save}</SubmitButton></div>
    </form>
  );
}

export function PrintButton({ label }: { label: string }) {
  return <Button type="button" variant="primary" size="sm" icon="download" onClick={() => window.print()}>{label}</Button>;
}
