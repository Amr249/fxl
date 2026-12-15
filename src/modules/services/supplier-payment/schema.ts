import { z } from 'zod';
import { base, dateStr, needer, opt } from '@/modules/orders/schema';
import { checkPayee, PAY_CURRENCIES, payeeShape, type SupplierPay } from './payee';

export { PAY_CURRENCIES, PAY_METHODS } from './payee';
export const PAY_STATUSES = ['paid', 'failed'] as const;
/** Order statuses where FXL may record a payment to the supplier. */
export const PAYABLE_STATUSES = ['accepted', 'processing'] as const;

/** Answers kept in orders.details for type `supplier_payment`. */
export type SupplierPaymentDetailsData = SupplierPay & { purpose?: string; dueDate?: string };

/** Supplier payment request. `hasInvoice` = an own supplier invoice was uploaded (checked by the action). */
export const supplierPaymentSchema = (today: string) => z
  .object({
    ...base,
    ...payeeShape,
    purpose: opt,
    dueDate: dateStr,
    hasInvoice: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    const need = needer(ctx);
    checkPayee(v, need, v.intent !== 'draft');
    if (v.dueDate) need(v.dueDate >= today, 'dueDate', 'pastDate');
    if (v.intent === 'draft') return;
    need(v.prohibitedAck, 'prohibitedAck', 'prohibited');
    need(!!v.purpose, 'purpose', 'purpose');
    need(v.hasInvoice, 'invoiceFiles', 'invoiceFile');
  });
export type SupplierPaymentInput = z.infer<ReturnType<typeof supplierPaymentSchema>>;

/** Staff records a payment made to the supplier. */
export const recordSchema = (today: string) => z
  .object({
    orderId: z.string().uuid(),
    amount: z.coerce.number({ message: 'amount' }).positive('amount').max(1e10, 'amount'),
    currency: z.enum(PAY_CURRENCIES, { message: 'currency' }),
    rate: z.coerce.number({ message: 'rate' }).positive('rate').max(1e6, 'rate').optional(),
    reference: z.string().trim().max(120).optional().transform((v) => v || undefined),
    paidAt: z.string({ message: 'paidAt' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'paidAt'),
    status: z.enum(PAY_STATUSES, { message: 'status' }),
    receipts: z.array(z.string().uuid()).max(10).default([]),
  })
  .superRefine((v, ctx) => needer(ctx)(v.paidAt <= today, 'paidAt', 'futureDate'));
export type RecordInput = z.infer<ReturnType<typeof recordSchema>>;
