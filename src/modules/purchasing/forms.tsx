'use client';

import { Alert, Field, Input, Select } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { purchaseItemAction, purchaseOverrideAction, purchaseStageAction, type PurchaseState } from './actions';
import { PRICE_CURRENCIES, PURCHASE_STAGES, purchasingDict } from './i18n';

/** Stage change (forward or back). `locked` = waiting for payment: the fields and the button are disabled; the server refuses it too. */
export function PurchaseStageForm({ locale, orderId, stage, locked }: { locale: string; orderId: string; stage: string | null; locked: boolean }) {
  const d = purchasingDict(locale);
  const [state, onSubmit, pending] = useFormAction<PurchaseState>(purchaseStageAction, null);
  const i = PURCHASE_STAGES.findIndex((s) => s === stage);
  const next = PURCHASE_STAGES[Math.min(i + 1, PURCHASE_STAGES.length - 1)];
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="orderId" value={orderId} />
      <Field label={d.stage}>
        <Select name="stage" defaultValue={next} disabled={locked}>
          {PURCHASE_STAGES.map((s) => <option key={s} value={s} disabled={s === stage}>{d.stages[s]}</option>)}
        </Select>
      </Field>
      <Field label={d.note} optional={d.optional}><Input name="note" maxLength={500} disabled={locked} /></Field>
      <div><SubmitButton pending={pending} variant="accent" size="sm" icon="check" disabled={locked}>{d.move}</SubmitButton></div>
      {state?.error && <Alert>{state.error}</Alert>}
    </form>
  );
}

/** Management only: start purchasing before the invoice is paid. */
export function PurchaseOverrideForm({ locale, orderId }: { locale: string; orderId: string }) {
  const d = purchasingDict(locale);
  const [state, onSubmit, pending] = useFormAction<PurchaseState>(purchaseOverrideAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="orderId" value={orderId} />
      <div><SubmitButton pending={pending} variant="outline" size="sm" icon="lock">{d.startAnyway}</SubmitButton></div>
      {state?.error && <Alert>{state.error}</Alert>}
    </form>
  );
}

/** One product: factory and link (edit), price and currency (prices). Operations get no price fields at all. */
export function PurchaseItemForm({ locale, item, edit, prices }: {
  locale: string; edit: boolean; prices: boolean;
  item: { id: number; productUrl: string | null; factoryName: string | null; unitPrice?: string | null; priceCurrency?: string | null };
}) {
  const d = purchasingDict(locale);
  const [state, onSubmit, pending] = useFormAction<PurchaseState>(purchaseItemAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="itemId" value={item.id} />
      {edit && (
        <>
          <Field label={d.factory}><Input name="factoryName" defaultValue={item.factoryName ?? ''} maxLength={200} className="bg-white" /></Field>
          <Field label={d.link}><Input name="productUrl" type="url" inputMode="url" dir="ltr" defaultValue={item.productUrl ?? ''} maxLength={1000} className="bg-white text-start" /></Field>
        </>
      )}
      {prices && (
        <div className="grid grid-cols-[1fr_6rem] gap-3">
          <Field label={d.price}><Input name="unitPrice" type="number" step="0.01" min={0} defaultValue={item.unitPrice ?? ''} className="bg-white" /></Field>
          <Field label={d.currency}>
            <Select name="priceCurrency" defaultValue={item.priceCurrency ?? 'USD'} dir="ltr" className="bg-white">{PRICE_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
          </Field>
        </div>
      )}
      <div className="flex items-center gap-3">
        <SubmitButton pending={pending} variant="outline" size="sm" icon="check">{d.save}</SubmitButton>
        {state?.ok && <span className="text-sm text-muted">{state.ok}</span>}
      </div>
      {state?.error && <Alert>{state.error}</Alert>}
    </form>
  );
}
