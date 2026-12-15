'use client';

import Link from '@/ui/link';
import { useState } from 'react';
import { fill } from '@/lib/i18n';
import { Alert, Choice, Field, FormSection, Input, Select, Textarea } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { FileUpload } from '@/ui/upload';
import { createClaimAction, type ClaimFormState } from './actions';
import type { ClaimsDict } from './i18n';
import { CLAIM_CURRENCIES, CLAIM_FLOW, CLAIM_KINDS, type ClaimStatus } from './schema';
import { staffClaimAction } from './staff-actions';

/** One of the customer's shipments, already checked on the server (dates pre-formatted there). */
export type ClaimShipmentOption = {
  id: number; trackingNo: string; orderNo: string;
  state: 'ok' | 'noEta' | 'tooEarly' | 'openClaim';
  etaText: string | null; opensAtText: string | null;
  openClaim: { id: string; claimNo: string } | null;
  costText: string | null; capText: string | null; currency: string | null;
};

export function NewClaimForm({ t, locale, shipments, defaultShipment, staff }: {
  t: ClaimsDict; locale: string; shipments: ClaimShipmentOption[]; defaultShipment?: number;
  /** An employee opening the claim for this customer; `money` false hides the shipping cost and the cap (operations). */
  staff?: { customerId: string; money: boolean; action: (s: ClaimFormState, fd: FormData) => Promise<ClaimFormState> };
}) {
  const [state, onSubmit, pending] = useFormAction<ClaimFormState>(staff?.action ?? createClaimAction, null);
  const [sid, setSid] = useState<number | undefined>(defaultShipment);
  const sel = shipments.find((x) => x.id === sid);
  const [currency, setCurrency] = useState(sel?.currency && (CLAIM_CURRENCIES as readonly string[]).includes(sel.currency) ? sel.currency : 'USD');
  const fe = state?.fieldErrors ?? {};
  const blocked = !sel || sel.state !== 'ok';

  const pick = (v: string) => {
    const id = Number(v) || undefined;
    setSid(id);
    const s = shipments.find((x) => x.id === id);
    if (s?.currency && (CLAIM_CURRENCIES as readonly string[]).includes(s.currency)) setCurrency(s.currency);
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-8 rounded-xs bg-white p-5 sm:p-8" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {staff && <input type="hidden" name="customerId" value={staff.customerId} />}
      {state?.error && <Alert>{state.error}</Alert>}

      <FormSection title={t.secShipment}>
        <Field label={t.shipment} error={fe.shipmentId}>
          <Select name="shipmentId" value={sid ?? ''} onChange={(e) => pick(e.target.value)} aria-invalid={!!fe.shipmentId} dir="auto">
            <option value="">{t.shipmentPick}</option>
            {shipments.map((s) => <option key={s.id} value={s.id}>{s.trackingNo} · {s.orderNo}</option>)}
          </Select>
        </Field>
        {sel && (
          <div className="flex flex-col gap-4 rounded-xs bg-bg p-4">
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <div className="flex flex-col gap-1"><dt className="text-xs text-muted">{t.eta}</dt><dd className="text-ink">{sel.etaText ?? '—'}</dd></div>
              <div className="flex flex-col gap-1"><dt className="text-xs text-muted">{t.opensAt}</dt><dd className="text-ink">{sel.opensAtText ?? '—'}</dd></div>
              {(!staff || staff.money) && <>
              <div className="flex flex-col gap-1"><dt className="text-xs text-muted">{t.shippingCost}</dt><dd className="text-ink"><bdi dir="ltr">{sel.costText ?? '—'}</bdi></dd></div>
              <div className="flex flex-col gap-1"><dt className="text-xs text-muted">{t.cap}</dt><dd className="text-primary">{sel.capText ? <bdi dir="ltr">{sel.capText}</bdi> : <span className="text-muted">{t.capUnknown}</span>}</dd></div>
              </>}
            </dl>
            {sel.state === 'ok' && <Alert tone="success">{t.readyNow}</Alert>}
            {sel.state === 'tooEarly' && <Alert tone="warning">{fill(t.notYet, { date: sel.opensAtText ?? '—' })}</Alert>}
            {sel.state === 'noEta' && <Alert tone="warning">{t.noEta}</Alert>}
            {sel.state === 'openClaim' && sel.openClaim && (
              <Alert tone="info">
                {fill(t.hasOpen, { no: sel.openClaim.claimNo })}{' '}
                <Link href={`/${locale}/${staff ? 'staff/' : ''}claims/${sel.openClaim.id}`} className="border-b border-primary">{t.openExisting}</Link>
              </Alert>
            )}
          </div>
        )}
      </FormSection>

      <fieldset disabled={blocked} className="flex flex-col gap-8 disabled:opacity-60">
        <FormSection title={t.secDetails}>
          <div className="flex flex-col gap-2" role="radiogroup" aria-label={t.kindLabel}>
            <span className="text-sm text-ink">{t.kindLabel}</span>
            <Choice name="kind" defaultValue="damage" options={CLAIM_KINDS.map((k) => ({ value: k, label: t.kind[k], hint: t.kindHint[k], icon: k === 'damage' ? 'warning' : 'package' }))} />
            {fe.kind && <span className="text-xs text-accent-text">{fe.kind}</span>}
          </div>
          <Field label={t.description} hint={t.descriptionHint} error={fe.description}>
            <Textarea name="description" rows={6} maxLength={5000} required aria-invalid={!!fe.description} />
          </Field>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-[minmax(0,1fr)_160px]">
            <Field label={t.claimedAmount} optional={t.optional} hint={t.amountHint} error={fe.claimedAmount}>
              <Input name="claimedAmount" type="number" step="0.01" aria-invalid={!!fe.claimedAmount} />
            </Field>
            <Field label={t.currency} error={fe.currency}>
              <Select name="currency" value={currency} onChange={(e) => setCurrency(e.target.value)} dir="ltr">
                {CLAIM_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </Field>
          </div>
        </FormSection>

        <FormSection title={t.secEvidence}>
          <div className="flex flex-col gap-2">
            <span className="text-xs leading-relaxed text-muted">{t.evidenceHint}</span>
            <FileUpload name="files" kind="other" locale={locale} customerId={staff?.customerId} />
            {fe.files && <span className="text-xs text-accent-text">{fe.files}</span>}
          </div>
        </FormSection>
      </fieldset>

      <div className="flex justify-end">
        <SubmitButton variant="accent" icon="send" pending={pending} disabled={blocked}>{t.send}</SubmitButton>
      </div>
    </form>
  );
}

/** Staff decision box: status (only the allowed next steps), decided amount, note to the customer. */
export function StaffClaimForm({ t, locale, claim, capText, capOtherCurrency }: {
  t: ClaimsDict; locale: string;
  claim: { id: string; status: string; decidedAmount: string | null; currency: string; staffNote: string | null };
  capText?: string | null; capOtherCurrency?: string | null;
}) {
  const [state, onSubmit, pending] = useFormAction<ClaimFormState>(staffClaimAction, null);
  const fe = state?.fieldErrors ?? {};
  const s = t.staff;
  const next = [claim.status, ...(CLAIM_FLOW[claim.status as ClaimStatus] ?? [])];
  const final = claim.status === 'rejected' || claim.status === 'paid';
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="claimId" value={claim.id} />
      {state?.error && <Alert>{state.error}</Alert>}
      {state?.ok && <Alert tone="success">{state.ok}</Alert>}
      {final && <Alert tone="info">{s.finalHint}</Alert>}
      <Field label={s.setStatus} error={fe.status}>
        <Select name="status" defaultValue={claim.status} className="h-10 text-sm">
          {next.map((x) => <option key={x} value={x}>{(t.status as Record<string, string>)[x] ?? x}</option>)}
        </Select>
      </Field>
      <div className="grid grid-cols-[minmax(0,1fr)_110px] gap-2">
        <Field label={s.decidedAmount} hint={capOtherCurrency ? fill(s.capOtherCurrency, { currency: capOtherCurrency }) : capText ? fill(s.capInfo, { cap: capText }) : s.decidedHint} error={fe.decidedAmount}>
          <Input name="decidedAmount" type="number" step="0.01" defaultValue={claim.decidedAmount ?? ''} disabled={final} className="h-10 text-sm" aria-invalid={!!fe.decidedAmount} />
        </Field>
        <Field label={t.currency} error={fe.currency}>
          {final && <input type="hidden" name="currency" value={claim.currency} />}
          <Select name="currency" defaultValue={claim.currency} disabled={final} className="h-10 text-sm" dir="ltr">
            {CLAIM_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </Field>
      </div>
      <Field label={s.note} hint={s.noteHint} error={fe.note}>
        <Textarea name="note" rows={4} maxLength={2000} defaultValue={claim.staffNote ?? ''} aria-invalid={!!fe.note} />
      </Field>
      <div className="flex justify-end">
        <SubmitButton variant="accent" icon="check" pending={pending} size="sm">{s.save}</SubmitButton>
      </div>
    </form>
  );
}
