'use client';

import Link from '@/ui/link';
import { useId, useRef, useState } from 'react';
import { CountryPicker } from '@/modules/auth/country-picker';
import { dict as ordersDict } from '@/modules/orders/i18n';
import { MissingDocs } from '@/modules/orders/missing-docs';
import { OrderDocs } from '@/modules/orders/order-docs';
import { needsShipmentDocs, type RequiredDoc } from '@/modules/orders/required-docs';
import { ShipmentFields } from '@/modules/shipments/forms';
import { Alert, Field, FormSection, Icon, Input, Select, Textarea, cx, inputCls } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { addCustomerAction, staffShipmentAction, type EntryShipmentState, type NewCustomerState } from './actions';
import type { EntryFlow } from './flows';
import type { EntryDict } from './i18n';

/** Inline "add new customer" of the customer picker. A number or email already in use offers that customer instead. */
export function NewCustomerForm({ d, locale, flow, base, submit }: { d: EntryDict; locale: string; flow: EntryFlow; base: string; submit?: string }) {
  const [state, onSubmit, pending] = useFormAction<NewCustomerState>(addCustomerAction, null);
  const err = (f: string) => state?.fields?.[f];
  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="flow" value={flow} />
      <Field label={d.fullName} error={err('fullName')}><Input name="fullName" maxLength={120} autoComplete="off" required aria-invalid={!!err('fullName')} /></Field>
      <Field label={d.company} optional={d.optional}><Input name="companyName" maxLength={160} autoComplete="off" /></Field>
      {/* not a <label>: the picker has its own button and search box */}
      <div className="flex flex-col gap-2" role="group" aria-label={d.country}>
        <span className="text-sm text-ink">{d.country}</span>
        <CountryPicker name="country" locale={locale} className={inputCls} searchLabel={d.countrySearch} emptyLabel={d.countryNone} />
        {err('country') && <span className="text-xs text-accent-text">{err('country')}</span>}
      </div>
      <Field label={d.phone} error={err('phone')}><Input name="phone" type="tel" dir="ltr" className="text-start" maxLength={20} autoComplete="off" required aria-invalid={!!err('phone')} /></Field>
      <Field label={d.email} optional={d.optional} error={err('email')}><Input name="email" type="email" dir="ltr" className="text-start" maxLength={160} autoComplete="off" aria-invalid={!!err('email')} /></Field>
      {state?.error && !Object.values(state.fields ?? {}).includes(state.error) && (
        <div>
          <Alert tone={state.existing ? 'warning' : 'danger'}>
            {state.error}
            {state.existing && <> <Link href={`${base}?customer=${state.existing.id}`} className="underline underline-offset-4">{d.useExisting}</Link></>}
          </Alert>
        </div>
      )}
      <div><SubmitButton pending={pending} variant="primary" icon="plus">{submit ?? d.saveCustomer}</SubmitButton></div>
    </form>
  );
}

/** "Add a new customer": a button that opens the form in a side panel. Saving returns to the flow with the customer chosen. */
export function NewCustomerPanel(props: { d: EntryDict; locale: string; flow: EntryFlow; base: string }) {
  const { d, locale } = props;
  const box = useRef<HTMLDialogElement>(null);
  const title = useId();
  const close = () => box.current?.close();
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => box.current?.showModal()}
        className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xs bg-accent px-4 text-sm whitespace-nowrap text-white hover:opacity-90">
        <Icon name="plus" size={16} />{d.addCustomer}
      </button>
      {/* a click on the dimmed page closes it; Escape does so by itself */}
      <dialog ref={box} aria-labelledby={title} onClick={(e) => { if (e.target === e.currentTarget) close(); }}
        className="m-0 ms-auto h-dvh max-h-none w-full max-w-[440px] bg-white p-0 text-ink backdrop:bg-ink/40">
        <div className="flex min-h-full flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
            <h2 id={title} className="text-lg text-ink">{d.addCustomer}</h2>
            <button type="button" onClick={close} aria-label={locale === 'en' ? 'Close' : 'إغلاق'} className="grid size-10 place-items-center rounded-xs text-ink hover:bg-bg"><Icon name="close" /></button>
          </div>
          <div className="p-5"><NewCustomerForm {...props} /></div>
        </div>
      </dialog>
    </>
  );
}

type Opt = { value: string; label: string };

/**
 * New shipment for the chosen customer: one of their orders that can take a shipment (the server lists a page of them),
 * or a quick order written together with the shipment; then the usual shipment fields.
 */
export function StaffShipmentForm({ d, locale, customerId, orders, orderId, quickTypes, countries, stageNames, cancelHref }: {
  d: EntryDict; locale: string; customerId: string; orders: (Opt & { meta: string; missing: RequiredDoc[] })[]; orderId?: string;
  quickTypes: Opt[]; countries: Opt[]; stageNames: Record<string, string>; cancelHref: string;
}) {
  const [state, onSubmit, pending] = useFormAction<EntryShipmentState>(staffShipmentAction, null);
  const [choice, setChoice] = useState<'existing' | 'quick'>(orders.length ? 'existing' : 'quick');
  const [type, setType] = useState('shipping');
  const [picked, setPicked] = useState(orders.find((o) => o.value === orderId)?.value ?? orders[0]?.value);
  const lacking = orders.find((o) => o.value === picked)?.missing ?? [];
  const blocked = choice === 'existing' && lacking.length > 0;
  const err = (f: string) => state?.fields?.[f];
  const od = ordersDict(locale);
  const tab = (v: 'existing' | 'quick', label: string, off = false) => (
    <label className={cx('flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xs px-4 py-2 text-center text-sm', choice === v ? 'bg-primary text-white' : 'bg-bg text-ink hover:bg-tint', off && 'pointer-events-none opacity-50')}>
      <input type="radio" name="orderChoice" value={v} checked={choice === v} disabled={off} onChange={() => setChoice(v)} className="sr-only" />
      {label}
    </label>
  );
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="customerId" value={customerId} />
      <FormSection title={d.orderFor}>
        <div className="flex flex-col gap-2 sm:flex-row" role="radiogroup" aria-label={d.orderFor}>
          {tab('existing', d.existingOrder, !orders.length)}
          {tab('quick', d.quickOrder)}
        </div>
        {choice === 'existing' ? (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm text-ink">{d.pickOrder}</legend>
            {orders.map((o) => (
              <label key={o.value} className="flex cursor-pointer items-center gap-3 rounded-xs bg-bg p-3 text-sm has-[:checked]:bg-tint">
                <input type="radio" name="orderId" value={o.value} checked={o.value === picked} onChange={() => setPicked(o.value)} className="size-4 shrink-0 accent-primary" />
                <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <bdi dir="ltr" className="text-ink">{o.label}</bdi>
                  <span className="text-xs text-muted">{o.meta}</span>
                </span>
              </label>
            ))}
            <p className="text-xs text-muted">{d.ordersHint}</p>
            {blocked && <div className="mt-2"><MissingDocs key={picked} locale={locale} orderId={picked!} missing={lacking} note={od.docs.forShipment} /></div>}
            {err('orderId') && <p className="text-xs text-accent-text" role="alert">{err('orderId')}</p>}
          </fieldset>
        ) : (
          <div className="grid gap-4 rounded-xs bg-bg p-4 sm:grid-cols-2 [&_select]:bg-white [&_textarea]:bg-white">
            {!orders.length && <p className="text-sm text-body sm:col-span-2">{d.noOrders}</p>}
            <Field label={d.quickType} error={err('quickType')}>
              <Select name="quickType" value={type} onChange={(e) => setType(e.target.value)}>{quickTypes.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
            </Field>
            {type === 'shipping' && (
              <Field label={d.quickDest}>
                <Select name="quickDestCountry" defaultValue="SA">{countries.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
              </Field>
            )}
            <Field label={d.quickDesc} error={err('quickDescription')} className="sm:col-span-2">
              <Textarea name="quickDescription" maxLength={2000} className="min-h-20" aria-invalid={!!err('quickDescription')} />
            </Field>
            {needsShipmentDocs(type) && (
              <div className="flex flex-col gap-4 sm:col-span-2">
                <p className="text-sm text-ink">{od.docs.title}</p>
                <OrderDocs locale={locale} customerId={customerId} required only errors={state?.fields} />
              </div>
            )}
            <p className="text-xs leading-relaxed text-muted sm:col-span-2">{d.quickSub}</p>
          </div>
        )}
      </FormSection>
      <ShipmentFields locale={locale} names={stageNames} />
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      <div className="flex flex-col-reverse gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
        <Link href={cancelHref} className="py-3 text-center text-sm text-muted hover:text-primary">{locale === 'en' ? 'Cancel' : 'إلغاء'}</Link>
        <SubmitButton pending={pending} variant="accent" icon="plus">{d.createShipment}</SubmitButton>
      </div>
    </form>
  );
}
