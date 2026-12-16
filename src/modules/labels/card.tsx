'use client';

// The "Carton labels" card, the same on the customer's order page and the staff one: the saved numbers are
// filled in, either side can correct them, and "Open labels" prints / shares the labels with the saved numbers.
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { fill } from '@/lib/i18n';
import { ButtonLink, Card, Field, Input } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { saveLabelsAction, type LabelsState } from './actions';
import { labelsDict } from './i18n';
import type { SavedLabels } from './saved';

export function LabelsCard({ locale, orderId, side, saved, labelsHref, savedAt, children }: {
  locale: string; orderId: string; side: 'customer' | 'staff'; saved: SavedLabels | null; labelsHref: string; savedAt: string; children?: React.ReactNode;
}) {
  const [state, action, pending] = useFormAction<LabelsState>(saveLabelsAction, null);
  const router = useRouter();
  useEffect(() => { if (state?.ok) router.refresh(); }, [state, router]); // show the saved numbers and the open button
  const t = labelsDict(locale);
  const num = (v: number | undefined) => (v ? String(v) : '');
  return (
    <Card title={t.card}>
      <form key={saved?.at ?? 'none'} onSubmit={action} className="flex flex-col gap-3" noValidate>
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="orderId" value={orderId} />
        <input type="hidden" name="side" value={side} />
        <Field label={t.cartons}><Input name="n" type="number" min={1} max={500} required inputMode="numeric" dir="ltr" className="text-start" defaultValue={num(saved?.n)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t.kg}><Input name="kg" type="number" min={0} step="any" inputMode="decimal" dir="ltr" className="text-start" defaultValue={num(saved?.kg)} /></Field>
          <Field label={t.cbm}><Input name="cbm" type="number" min={0} step="any" inputMode="decimal" dir="ltr" className="text-start" defaultValue={num(saved?.cbm)} /></Field>
        </div>
        <p className="text-xs leading-relaxed text-muted">
          {saved ? fill(t.savedBy, { who: saved.by === 'staff' ? t.byStaff : t.byCustomer, at: savedAt }) : t.none}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <SubmitButton pending={pending} size="sm" variant="outline" icon={false}>{t.save}</SubmitButton>
          {saved
            ? <ButtonLink href={labelsHref} target="_blank" variant="primary" size="sm" icon="download">{t.open}</ButtonLink>
            : <span />}
        </div>
        {children}
      </form>
    </Card>
  );
}
