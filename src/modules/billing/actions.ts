'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { fill } from '@/lib/i18n';
import { requireCustomer } from '@/modules/auth/session';
import { dict } from './i18n';
import { RECEIPT_METHODS } from './kinds';
import { submitBankTransfer } from './service';
import type { FormState } from './staff-actions';

const loc = (fd: FormData) => (fd.get('locale') === 'en' ? 'en' : 'ar');

const transferSchema = z.object({
  invoiceId: z.string().uuid(),
  amount: z.coerce.number({ message: 'amount' }).positive('amount'),
  transferDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date'),
  receipt: z.string().uuid('receipt'),
  method: z.enum(RECEIPT_METHODS).catch('bank_transfer'),
});

/** Customer: bank transfer or wallet receipt + amount + date → pending payment for staff review. */
export async function submitTransferAction(_: FormState, fd: FormData): Promise<FormState> {
  const locale = loc(fd);
  const c = await requireCustomer(locale);
  const t = dict(locale);
  const p = transferSchema.safeParse({ invoiceId: fd.get('invoiceId'), amount: fd.get('amount') || undefined, transferDate: fd.get('transferDate'), receipt: fd.getAll('receipt')[0] ?? '', method: fd.get('method') });
  if (!p.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of p.error.issues) fieldErrors[String(i.path[0])] ??= t.errors[i.message] ?? t.errors.generic;
    return { error: Object.values(fieldErrors)[0], fieldErrors };
  }
  const date = new Date(`${p.data.transferDate}T12:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.getTime() > Date.now() + 86_400_000) return { error: t.errors.date, fieldErrors: { transferDate: t.errors.date } };
  const r = await submitBankTransfer(c, { invoiceId: p.data.invoiceId, amount: p.data.amount, transferDate: date, receiptFileId: p.data.receipt, method: p.data.method });
  if (!r.ok) {
    const msg = fill(t.errors[r.code] ?? t.errors.generic, r.vars ?? {});
    return { error: msg, fieldErrors: r.field ? { [r.field]: msg } : undefined };
  }
  revalidatePath(`/${locale}/invoices/${p.data.invoiceId}`);
  redirect(`/${locale}/invoices/${p.data.invoiceId}?pay=sent`);
}
