'use client';

import { Alert, Choice, Field, FormSection, Input, Select, Textarea } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { addEventAction, createShipmentAction, type ShipmentFormState } from './actions';
import { dict } from './i18n';
import { MODE_ICON, SHIPMENT_MODES, SHIPMENT_STAGES, stageIndex } from './stages';

function Feedback({ state }: { state: ShipmentFormState }) {
  if (!state) return null;
  return state.error ? <Alert tone="danger">{state.error}</Alert> : state.ok ? <Alert tone="success">{state.ok}</Alert> : null;
}

export function CreateShipmentForm({ locale, orderId, defaultMode }: { locale: string; orderId: string; defaultMode?: string | null }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction(createShipmentAction, null);
  if (state?.ok) return <Alert tone="success">{state.ok}</Alert>;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="orderId" value={orderId} />
      <FormSection title={t.mode}>
        <Choice name="mode" cols={3} defaultValue={defaultMode ?? 'sea'} options={SHIPMENT_MODES.map((m) => ({ value: m, label: t.modes[m], icon: MODE_ICON[m] }))} />
      </FormSection>
      <FormSection title={t.info}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.carrier} optional={locale === 'en' ? 'optional' : 'اختياري'}><Input name="carrier" maxLength={120} placeholder="Maersk, COSCO, Saudia Cargo" dir="ltr" /></Field>
          <Field label={t.containerNo} optional={locale === 'en' ? 'optional' : 'اختياري'}><Input name="containerNo" maxLength={40} placeholder="MSKU1234567" dir="ltr" /></Field>
          <Field label={t.blNo} optional={locale === 'en' ? 'optional' : 'اختياري'}><Input name="blNo" maxLength={60} dir="ltr" /></Field>
          <Field label={t.eta} optional={locale === 'en' ? 'optional' : 'اختياري'}><Input type="date" name="eta" dir="ltr" /></Field>
          <Field label={`${t.cbm} (${t.cbmUnit})`} optional={locale === 'en' ? 'optional' : 'اختياري'}><Input name="cbm" inputMode="decimal" dir="ltr" /></Field>
          <Field label={`${t.weight} (${t.kgUnit})`} optional={locale === 'en' ? 'optional' : 'اختياري'}><Input name="weightKg" inputMode="decimal" dir="ltr" /></Field>
        </div>
        <Field label={t.staff.trackingUrl} optional={locale === 'en' ? 'optional' : 'اختياري'}><Input type="url" name="trackingUrl" maxLength={500} placeholder="https://" dir="ltr" /></Field>
      </FormSection>
      <FormSection title={t.staff.firstStage}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.staff.stage}>
            <Select name="stage" defaultValue="picked_up">{SHIPMENT_STAGES.map((s) => <option key={s} value={s}>{t.stages[s]}</option>)}</Select>
          </Field>
          <Field label={t.staff.firstLocation} hint={t.staff.locationHint} optional={locale === 'en' ? 'optional' : 'اختياري'}><Input name="location" maxLength={160} /></Field>
        </div>
      </FormSection>
      <Feedback state={state} />
      <div><SubmitButton pending={pending} icon="plus">{t.staff.create}</SubmitButton></div>
    </form>
  );
}

export function AddEventForm({ locale, shipmentId, currentStage, now }: { locale: string; shipmentId: number; currentStage: string; now: string }) {
  const t = dict(locale);
  const [state, onSubmit, pending] = useFormAction(addEventAction, null);
  const next = SHIPMENT_STAGES[Math.min(stageIndex(currentStage) + 1, SHIPMENT_STAGES.length - 1)] ?? 'picked_up';
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="shipmentId" value={shipmentId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.staff.stage}>
          <Select name="stage" defaultValue={next} key={currentStage}>{SHIPMENT_STAGES.map((s) => <option key={s} value={s}>{t.stages[s]}</option>)}</Select>
        </Field>
        <Field label={t.staff.time}>
          <Input type="datetime-local" name="occurredAt" defaultValue={now} max={now} required dir="ltr" />
        </Field>
      </div>
      <Field label={t.staff.location} hint={t.staff.locationHint} optional={locale === 'en' ? 'optional' : 'اختياري'}><Input name="location" maxLength={160} /></Field>
      <Field label={t.staff.note} optional={locale === 'en' ? 'optional' : 'اختياري'}><Textarea name="note" maxLength={1000} className="min-h-20" /></Field>
      <Feedback state={state} />
      <div><SubmitButton pending={pending} icon="plus">{t.staff.saveEvent}</SubmitButton></div>
    </form>
  );
}
