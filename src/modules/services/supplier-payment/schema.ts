import { z } from 'zod';
import { base, dateStr, needer, opt, short } from '@/modules/orders/schema';

export const PAY_METHODS = ['bank', 'alipay', 'wechat'] as const;
export const PAY_CURRENCIES = ['CNY', 'USD'] as const;
export const PAY_STATUSES = ['paid', 'failed'] as const;
/** Order statuses where FXL may record a payment to the supplier. */
export const PAYABLE_STATUSES = ['accepted', 'processing'] as const;

/** Answers kept in orders.details for type `supplier_payment`. */
export type SupplierPaymentDetailsData = {
  beneficiary?: string; method?: (typeof PAY_METHODS)[number];
  bankName?: string; accountNo?: string; swift?: string; bankAddress?: string; walletId?: string;
  amount?: number; currency: (typeof PAY_CURRENCIES)[number]; purpose?: string; dueDate?: string;
};

const SWIFT = /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/;
const code = (max: number) => z.string().trim().max(max).optional().transform((v) => v?.replace(/\s+/g, '').toUpperCase() || undefined);

/** Supplier payment request. `hasInvoice` = an own supplier invoice was uploaded (checked by the action). */
export const supplierPaymentSchema = (today: string) => z
  .object({
    ...base,
    beneficiary: short,
    method: z.enum(PAY_METHODS).optional(),
    bankName: short,
    accountNo: code(60),
    swift: code(11),
    bankAddress: opt,
    walletId: z.string().trim().max(120).optional().transform((v) => v || undefined),
    amount: z.coerce.number().min(0).max(1e10).optional(),
    currency: z.enum(PAY_CURRENCIES).default('CNY'),
    purpose: opt,
    dueDate: dateStr,
    hasInvoice: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    const need = needer(ctx);
    if (v.swift) need(SWIFT.test(v.swift), 'swift', 'swiftFormat');
    if (v.dueDate) need(v.dueDate >= today, 'dueDate', 'pastDate');
    if (v.intent === 'draft') return;
    need(v.prohibitedAck, 'prohibitedAck', 'prohibited');
    need(!!v.beneficiary, 'beneficiary', 'beneficiary');
    need(!!v.method, 'method', 'method');
    if (v.method === 'bank') {
      need(!!v.bankName, 'bankName', 'bankName');
      need(!!v.accountNo, 'accountNo', 'accountNo');
      need(!!v.swift, 'swift', 'swift');
    }
    if (v.method === 'alipay' || v.method === 'wechat') need(!!v.walletId, 'walletId', 'walletId');
    need(!!v.amount && v.amount > 0, 'amount', 'amount');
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
