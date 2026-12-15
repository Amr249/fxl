'use client';

import { useEffect, useRef } from 'react';
import { Checkbox, Field, Input, Select } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import type { ShipmentsDict } from './i18n';
import { saveStageNamesAction, saveStatusAction, type StatusState } from './status-actions';
import { SHIPMENT_STAGES } from './stages';

type T = ShipmentsDict['admin'];

/** The base stages, an Arabic and an English name each, one save. */
export function StageNamesForm({ t, locale, rows }: { t: T; locale: string; rows: { key: string; ar: string; en: string; builtAr: string; builtEn: string }[] }) {
  const [, onSubmit, pending] = useFormAction<StatusState>(saveStageNamesAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <div className="hidden grid-cols-2 gap-4 text-xs text-muted sm:grid"><span>{t.nameAr}</span><span>{t.nameEn}</span></div>
      {rows.map((r) => (
        <div key={r.key} className="grid gap-2 sm:grid-cols-2 sm:gap-4">
          {/* re-keyed after a save so a cleared box shows the built-in name again */}
          <Input key={`ar${r.ar}`} name={`ar_${r.key}`} defaultValue={r.ar} placeholder={r.builtAr} maxLength={60} dir="rtl" aria-label={`${t.nameAr}: ${r.builtAr}`} />
          <Input key={`en${r.en}`} name={`en_${r.key}`} defaultValue={r.en} placeholder={r.builtEn} maxLength={60} dir="ltr" aria-label={`${t.nameEn}: ${r.builtEn}`} />
        </div>
      ))}
      <div><SubmitButton pending={pending} variant="accent" icon="check">{t.save}</SubmitButton></div>
    </form>
  );
}

/** One custom status: a new one (no `status`) or an existing one with its shown / hidden switch. */
export function StatusForm({ t, locale, stages, status }: {
  t: T; locale: string; stages: Record<string, string>;
  status?: { id: number; stage: string; labelAr: string; labelEn: string; sort: number; active: boolean };
}) {
  const [state, onSubmit, pending] = useFormAction<StatusState>(saveStatusAction, null);
  const form = useRef<HTMLFormElement>(null);
  // a new status: empty the boxes after it is added
  useEffect(() => { if (!status && state?.ok) form.current?.reset(); }, [state, status]);
  return (
    <form ref={form} onSubmit={onSubmit} className="flex flex-col gap-3" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {status && <input type="hidden" name="id" value={status.id} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_6rem]">
        <Field label={t.nameAr}><Input name="labelAr" defaultValue={status?.labelAr} maxLength={60} dir="rtl" required /></Field>
        <Field label={t.nameEn}><Input name="labelEn" defaultValue={status?.labelEn} maxLength={60} dir="ltr" required /></Field>
        <Field label={t.parent}>
          <Select name="stage" defaultValue={status?.stage ?? SHIPMENT_STAGES[0]}>{SHIPMENT_STAGES.map((k) => <option key={k} value={k}>{stages[k] ?? k}</option>)}</Select>
        </Field>
        <Field label={t.order}><Input name="sort" defaultValue={status?.sort ?? 0} inputMode="numeric" maxLength={4} dir="ltr" /></Field>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <SubmitButton pending={pending} variant={status ? 'outline' : 'accent'} size="sm" icon={status ? 'check' : 'plus'}>{status ? t.save : t.add}</SubmitButton>
        {status && <Checkbox name="active" defaultChecked={status.active} label={t.active} />}
      </div>
    </form>
  );
}
