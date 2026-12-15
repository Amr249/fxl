'use client';

import { Alert, Card, Field, InfoGrid, Select, Textarea } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { handoffAction, type HandoffFormState } from './actions';
import { HANDOFF_DEPTS, handoffDict } from './i18n';
import type { HandoffState } from './repo';

/**
 * Hand-over card for the staff order page. `state` is the current hand-over (null = not handed over yet), `ops` the active
 * operations staff. With `canEdit` false it only shows the hand-over (operations and finance viewers); load all three with handoffRepo.card().
 */
export function HandoffCard({ locale, orderId, state, ops, canEdit = true }: {
  locale: string; orderId: string; state: HandoffState | null; ops: { id: string; name: string }[]; canEdit?: boolean;
}) {
  const d = handoffDict(locale);
  const [res, onSubmit, pending] = useFormAction<HandoffFormState>(handoffAction, null);
  if (!state && !canEdit) return null;
  return (
    <Card label={d.label} title={d.title}>
      <div className="flex flex-col gap-5">
        {state && (
          <InfoGrid cols={2} items={[
            { label: d.dept, value: d.depts[state.dept] ?? state.dept },
            { label: d.assignee, value: state.assignee ?? d.anyone },
            { label: d.at, value: state.at },
            { label: d.by, value: state.by ?? '—' },
            ...(state.note ? [{ label: d.note, value: <span className="whitespace-pre-wrap">{state.note}</span> }] : []),
          ]} />
        )}
        {canEdit && (
          <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="orderId" value={orderId} />
            <Field label={d.dept}>
              <Select name="dept" defaultValue={state?.dept ?? 'shipping'}>{HANDOFF_DEPTS.map((x) => <option key={x} value={x}>{d.depts[x]}</option>)}</Select>
            </Field>
            <Field label={d.assignee}>
              <Select name="staffId" defaultValue={state?.assignedStaffId ?? ''}>
                <option value="">{d.anyone}</option>
                {ops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
            <Field label={d.note} optional={d.optional}><Textarea name="note" maxLength={1000} defaultValue={state?.note ?? ''} className="min-h-20" /></Field>
            <div className="flex items-center gap-3">
              <SubmitButton pending={pending} variant={state ? 'outline' : 'accent'} icon="send">{state ? d.update : d.send}</SubmitButton>
              {res?.ok && <span className="text-sm text-muted">{res.ok}</span>}
            </div>
            {res?.error && <Alert>{res.error}</Alert>}
          </form>
        )}
      </div>
    </Card>
  );
}
