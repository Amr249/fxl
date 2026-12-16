'use client';

import { useState } from 'react';
import { Alert, Choice, Field, FormSection, Input, Select, Textarea } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { addEventAction, createShipmentAction, type ShipmentFormState } from './actions';
import { pick } from '@/lib/i18n';
import { dict } from './i18n';
import { MODE_ICON, SHIPMENT_MODES, SHIPMENT_STAGES, stageIndex } from './stages';

function Feedback({ state }: { state: ShipmentFormState }) {
  if (!state) return null;
  return state.error ? <Alert tone="danger">{state.error}</Alert> : state.ok ? <Alert tone="success">{state.ok}</Alert> : null;
}

/** `stages`: the stage names the owner chose (statuses.ts stageLabels); the built-in names when left out. */
export function CreateShipmentForm({ locale, orderId, defaultMode, stages }: { locale: string; orderId: string; defaultMode?: string | null; stages?: Record<string, string> }) {
  const t = dict(locale);
  const names: Record<string, string> = stages ?? t.stages;
  const [state, onSubmit, pending] = useFormAction(createShipmentAction, null);
  if (state?.ok) return <Alert tone="success">{state.ok}</Alert>;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="orderId" value={orderId} />
      <ShipmentFields locale={locale} defaultMode={defaultMode} names={names} />
      <Feedback state={state} />
      <div><SubmitButton pending={pending} icon="plus">{t.staff.create}</SubmitButton></div>
    </form>
  );
}

/** The shipment's own fields (mode, carrier, numbers, dates, first status), shared with the staff "new shipment" flow. */
export function ShipmentFields({ locale, defaultMode, names }: { locale: string; defaultMode?: string | null; names: Record<string, string> }) {
  const t = dict(locale);
  return (
    <>
      <FormSection title={t.mode}>
        <Choice name="mode" cols={3} defaultValue={defaultMode ?? 'sea'} options={SHIPMENT_MODES.map((m) => ({ value: m, label: t.modes[m], icon: MODE_ICON[m] }))} />
      </FormSection>
      <FormSection title={t.info}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.carrier} optional={pick(locale, 'اختياري', 'optional', '选填')}><Input name="carrier" maxLength={120} placeholder="Maersk, COSCO, Saudia Cargo" dir="ltr" /></Field>
          <Field label={t.containerNo} optional={pick(locale, 'اختياري', 'optional', '选填')}><Input name="containerNo" maxLength={40} placeholder="MSKU1234567" dir="ltr" /></Field>
          <Field label={t.blNo} optional={pick(locale, 'اختياري', 'optional', '选填')}><Input name="blNo" maxLength={60} dir="ltr" /></Field>
          <Field label={t.eta} optional={pick(locale, 'اختياري', 'optional', '选填')}><Input type="date" name="eta" dir="ltr" /></Field>
          <Field label={`${t.cbm} (${t.cbmUnit})`} optional={pick(locale, 'اختياري', 'optional', '选填')}><Input name="cbm" inputMode="decimal" dir="ltr" /></Field>
          <Field label={`${t.weight} (${t.kgUnit})`} optional={pick(locale, 'اختياري', 'optional', '选填')}><Input name="weightKg" inputMode="decimal" dir="ltr" /></Field>
        </div>
        <Field label={t.staff.trackingUrl} optional={pick(locale, 'اختياري', 'optional', '选填')}><Input type="url" name="trackingUrl" maxLength={500} placeholder="https://" dir="ltr" /></Field>
      </FormSection>
      <FormSection title={t.staff.firstStage}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.staff.stage}>
            <Select name="stage" defaultValue="awaiting">{SHIPMENT_STAGES.map((s) => <option key={s} value={s}>{names[s] ?? s}</option>)}</Select>
          </Field>
          <Field label={t.staff.firstLocation} hint={t.staff.locationHint} optional={pick(locale, 'اختياري', 'optional', '选填')}><Input name="location" maxLength={160} /></Field>
        </div>
      </FormSection>
    </>
  );
}

/** `statuses`: the owner's active custom statuses; the ones under the chosen stage are offered as a finer label for the update. */
export function AddEventForm({ locale, shipmentId, currentStage, now, stages, statuses = [] }: {
  locale: string; shipmentId: number; currentStage: string; now: string; stages?: Record<string, string>; statuses?: { id: number; stage: string; label: string }[];
}) {
  const t = dict(locale);
  const names: Record<string, string> = stages ?? t.stages;
  const [state, onSubmit, pending] = useFormAction(addEventAction, null);
  const next = SHIPMENT_STAGES[Math.min(stageIndex(currentStage) + 1, SHIPMENT_STAGES.length - 1)] ?? 'awaiting';
  const [stage, setStage] = useState<string>(next);
  const offered = statuses.filter((x) => x.stage === stage);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="shipmentId" value={shipmentId} />
      <div className="grid gap-4">
        <Field label={t.staff.stage}>
          <Select name="stage" value={stage} onChange={(e) => setStage(e.target.value)}>{SHIPMENT_STAGES.map((s) => <option key={s} value={s}>{names[s] ?? s}</option>)}</Select>
        </Field>
        <Field label={t.staff.time}>
          <Input type="datetime-local" name="occurredAt" defaultValue={now} max={now} required dir="ltr" />
        </Field>
      </div>
      {offered.length > 0 && (
        <Field label={t.staff.status} optional={pick(locale, 'اختياري', 'optional', '选填')}>
          <Select name="statusId" defaultValue="" key={stage}>
            <option value="">{t.staff.statusNone}</option>
            {offered.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </Select>
        </Field>
      )}
      <Field label={t.staff.location} hint={t.staff.locationHint} optional={pick(locale, 'اختياري', 'optional', '选填')}><Input name="location" maxLength={160} /></Field>
      <Field label={t.staff.note} optional={pick(locale, 'اختياري', 'optional', '选填')}><Textarea name="note" maxLength={1000} className="min-h-20" /></Field>
      <Feedback state={state} />
      <div><SubmitButton pending={pending} icon="plus">{t.staff.saveEvent}</SubmitButton></div>
    </form>
  );
}
