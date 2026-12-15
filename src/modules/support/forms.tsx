'use client';

import { Alert, Field, FormSection, Input, Select, Textarea } from '@/ui';
import { SubmitButton, useFormAction } from '@/ui/client';
import { FileUpload } from '@/ui/upload';
import { createTicketAction, replyTicketAction, type TicketFormState } from './actions';
import type { SupportDict } from './i18n';
import { TICKET_CATEGORIES } from './schema';
import { staffReplyAction } from './staff-actions';

export function NewTicketForm({ t, locale, orders, defaultOrder, defaultCategory, staff }: {
  t: SupportDict; locale: string; orders: { id: string; orderNo: string }[]; defaultOrder?: string; defaultCategory?: string;
  /** An employee opening the ticket for this customer. */
  staff?: { customerId: string; action: (s: TicketFormState, fd: FormData) => Promise<TicketFormState> };
}) {
  const [state, onSubmit, pending] = useFormAction<TicketFormState>(staff?.action ?? createTicketAction, null);
  const fe = state?.fieldErrors ?? {};
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-8 rounded-xs bg-white p-5 sm:p-8" noValidate>
      <input type="hidden" name="locale" value={locale} />
      {staff && <input type="hidden" name="customerId" value={staff.customerId} />}
      {state?.error && <Alert>{state.error}</Alert>}
      <FormSection title={t.secTopic}>
        <Field label={t.subject} hint={t.subjectHint} error={fe.subject}>
          <Input name="subject" maxLength={160} required aria-invalid={!!fe.subject} />
        </Field>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label={t.categoryLabel} error={fe.category}>
            <Select name="category" defaultValue={defaultCategory ?? 'other'} aria-invalid={!!fe.category}>
              {TICKET_CATEGORIES.map((c) => <option key={c} value={c}>{t.category[c]}</option>)}
            </Select>
          </Field>
          <Field label={t.orderLabel} hint={t.orderHint} error={fe.orderId}>
            <Select name="orderId" defaultValue={defaultOrder ?? ''} aria-invalid={!!fe.orderId} dir="auto">
              <option value="">{t.orderNone}</option>
              {orders.map((o) => <option key={o.id} value={o.id}>{o.orderNo}</option>)}
            </Select>
          </Field>
        </div>
      </FormSection>
      <FormSection title={t.secMessage}>
        <Field label={t.message} hint={staff ? undefined : t.messageHint} error={fe.body}>
          <Textarea name="body" rows={6} maxLength={5000} required aria-invalid={!!fe.body} />
        </Field>
        <div className="flex flex-col gap-2">
          <span className="text-sm text-ink">{t.attachments}</span>
          <FileUpload name="files" kind="ticket" locale={locale} customerId={staff?.customerId} />
          {fe.files && <span className="text-xs text-accent-text">{fe.files}</span>}
        </div>
      </FormSection>
      <div className="flex justify-end">
        <SubmitButton variant="accent" icon="send" pending={pending}>{t.send}</SubmitButton>
      </div>
    </form>
  );
}

/** Customer reply box. Remount it (key) after a reply so the text and files clear. */
export function ReplyForm({ t, locale, ticketId, hint }: { t: SupportDict; locale: string; ticketId: string; hint?: string }) {
  const [state, onSubmit, pending] = useFormAction<TicketFormState>(replyTicketAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="ticketId" value={ticketId} />
      {hint && <Alert tone="info">{hint}</Alert>}
      {state?.error && <Alert>{state.error}</Alert>}
      <Field label={t.reply} error={state?.fieldErrors?.body}>
        <Textarea name="body" rows={4} maxLength={5000} placeholder={t.replyPlaceholder} aria-invalid={!!state?.fieldErrors?.body} />
      </Field>
      <FileUpload name="files" kind="ticket" locale={locale} compact />
      <div className="flex justify-end">
        <SubmitButton variant="accent" icon="send" pending={pending}>{t.sendReply}</SubmitButton>
      </div>
    </form>
  );
}

/** Staff reply box: files are stored under the ticket's customer so they can open them. */
export function StaffReplyForm({ t, locale, ticketId, customerId, defaultAfter = 'answered' }: { t: SupportDict; locale: string; ticketId: string; customerId: string; defaultAfter?: string }) {
  const [state, onSubmit, pending] = useFormAction<TicketFormState>(staffReplyAction, null);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="ticketId" value={ticketId} />
      {state?.error && <Alert>{state.error}</Alert>}
      <Field label={t.staff.replyTitle} hint={t.staff.staffNote} error={state?.fieldErrors?.body}>
        <Textarea name="body" rows={5} maxLength={5000} placeholder={t.staff.replyPlaceholder} aria-invalid={!!state?.fieldErrors?.body} />
      </Field>
      <FileUpload name="files" kind="ticket" customerId={customerId} locale={locale} compact />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Field label={t.staff.after} className="w-full sm:w-64">
          <Select name="after" defaultValue={defaultAfter} className="h-10 text-sm">
            <option value="answered">{t.staff.afterAnswered}</option>
            <option value="resolved">{t.staff.afterResolved}</option>
            <option value="closed">{t.staff.afterClosed}</option>
          </Select>
        </Field>
        <SubmitButton variant="accent" icon="send" pending={pending}>{t.staff.sendReply}</SubmitButton>
      </div>
    </form>
  );
}
