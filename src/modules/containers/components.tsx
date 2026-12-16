'use client';

import { useState } from 'react';
import { Alert, Button, ButtonLink, Field, Input, Select, Textarea } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { SHIPMENT_STAGES, stageIndex } from '@/modules/shipments/stages';
import { containerDeleteAction, containerSaveAction, containerStatusAction, type ContainerState } from './actions';
import type { ContainersDict } from './i18n';
import { CONTAINER_STAGES, CAPACITY_CBM, CONTAINER_TYPES } from './rules';

type Port = { id: number; country: string; nameAr: string; nameEn: string };
type Card = {
  id: string; number: string; carrier: string | null; type: string; loadingPortId: number | null; arrivalPortId: number | null; voyage: string | null;
  departureOn: string | null; etaOn: string | null; prepDeadlineOn: string | null; note: string | null;
};

/** New container, or the card of an existing one. Loading ports are the Chinese ones, arrival ports the rest. */
export function ContainerForm({ d, locale, ports, container, cancelHref }: { d: ContainersDict; locale: string; ports: Port[]; container?: Card; cancelHref?: string }) {
  const [state, action, pending] = useFormAction<ContainerState>(containerSaveAction, null);
  const name = (p: Port) => (locale !== 'ar' ? p.nameEn : p.nameAr);
  const c = container;
  const portSelect = (field: 'loadingPortId' | 'arrivalPortId', list: Port[]) => (
    <Select name={field} defaultValue={c?.[field] ?? ''}>
      <option value="">{d.none}</option>
      {list.map((p) => <option key={p.id} value={p.id}>{name(p)}</option>)}
    </Select>
  );
  return (
    <form onSubmit={action} className="grid gap-4 sm:grid-cols-2" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {c && <input type="hidden" name="id" value={c.id} />}
      <Field label={d.number}><Input name="number" defaultValue={c?.number} maxLength={24} placeholder="MSKU1234567" dir="ltr" className="uppercase" required autoFocus={!c} /></Field>
      <Field label={d.type}>
        <Select name="type" defaultValue={c?.type ?? '40HC'}>
          {CONTAINER_TYPES.map((t) => <option key={t} value={t}>{d.types[t]} · {CAPACITY_CBM[t]} {d.cbm}</option>)}
        </Select>
      </Field>
      <Field label={d.carrier} optional={d.optional}><Input name="carrier" defaultValue={c?.carrier ?? ''} maxLength={120} dir="ltr" /></Field>
      <Field label={d.voyage} optional={d.optional}><Input name="voyage" defaultValue={c?.voyage ?? ''} maxLength={60} dir="ltr" /></Field>
      <Field label={d.loadingPort} optional={d.optional}>{portSelect('loadingPortId', ports.filter((p) => p.country === 'CN'))}</Field>
      <Field label={d.arrivalPort} optional={d.optional}>{portSelect('arrivalPortId', ports.filter((p) => p.country !== 'CN'))}</Field>
      <Field label={d.prepDeadline} optional={d.optional}><Input name="prepDeadlineOn" type="date" defaultValue={c?.prepDeadlineOn ?? ''} dir="ltr" /></Field>
      <Field label={d.departure} optional={d.optional}><Input name="departureOn" type="date" defaultValue={c?.departureOn ?? ''} dir="ltr" /></Field>
      <Field label={d.eta} optional={d.optional}><Input name="etaOn" type="date" defaultValue={c?.etaOn ?? ''} dir="ltr" /></Field>
      <Field label={d.note} optional={d.optional} className="sm:col-span-2"><Textarea name="note" defaultValue={c?.note ?? ''} maxLength={2000} className="min-h-20" /></Field>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <SubmitButton pending={pending} variant="accent" icon="check">{c ? d.save : d.create}</SubmitButton>
        {cancelHref && <ButtonLink href={cancelHref} variant="outline">{d.cancel}</ButtonLink>}
      </div>
      {state?.error && <div className="sm:col-span-2"><Alert>{state.error}</Alert></div>}
    </form>
  );
}

/** Deletes a container that has not departed. Two steps: the first press only asks, the second deletes. */
export function ContainerDeleteForm({ d, locale, containerId }: { d: ContainersDict; locale: string; containerId: string }) {
  const [state, action, pending] = useFormAction<ContainerState>(containerDeleteAction, null);
  const [confirm, setConfirm] = useState(false);
  if (!confirm) return <div><Button type="button" variant="danger" size="sm" icon="close" onClick={() => setConfirm(true)}>{d.delete}</Button></div>;
  return (
    <form onSubmit={action} className="flex flex-col gap-3">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={containerId} />
      <div className="flex flex-wrap gap-2">
        <SubmitButton pending={pending} variant="danger" size="sm" icon="close">{d.deleteConfirm}</SubmitButton>
        <Button type="button" variant="white" size="sm" icon={false} onClick={() => setConfirm(false)}>{d.cancel}</Button>
      </div>
      {state?.error && <Alert>{state.error}</Alert>}
    </form>
  );
}

/** One-click update: the next stage is preselected, so a single press moves the container and all its shipments. */
export function ContainerStatusForm({ d, locale, containerId, status, stages }: { d: ContainersDict; locale: string; containerId: string; status: string; stages: Record<string, string> }) {
  const [state, action, pending] = useFormAction<ContainerState>(containerStatusAction, null);
  const next = SHIPMENT_STAGES[Math.min(stageIndex(status) + 1, SHIPMENT_STAGES.length - 1)] ?? CONTAINER_STAGES[0];
  return (
    <form onSubmit={action} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="containerId" value={containerId} />
      <Field label={d.stage}>
        <Select name="stage" defaultValue={next} key={status}>{CONTAINER_STAGES.map((s) => <option key={s} value={s}>{stages[s]}</option>)}</Select>
      </Field>
      <Field label={d.newEta} optional={d.optional}><Input name="etaOn" type="date" dir="ltr" /></Field>
      <Field label={d.note} optional={d.optional}><Textarea name="note" maxLength={1000} className="min-h-20" /></Field>
      <div><SubmitButton pending={pending} variant="accent" icon="send">{d.saveUpdate}</SubmitButton></div>
      {state?.error && <Alert>{state.error}</Alert>}
      {state?.ok && <Alert tone="success">{state.ok}</Alert>}
    </form>
  );
}
