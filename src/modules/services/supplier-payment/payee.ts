import { z } from 'zod';

// Who FXL pays and how, when it pays the customer's supplier for them: the supplier payment request and the shipping request
// ask the same questions. No imports from modules/orders: its schema uses this file.

export const PAY_METHODS = ['bank', 'alipay', 'wechat'] as const;
export const PAY_CURRENCIES = ['USD', 'CNY', 'SAR', 'SDG'] as const;
export type PayMethod = (typeof PAY_METHODS)[number];

/** Saved in orders.details: the whole answer of a supplier payment request, `details.supplierPay` on a shipping request. */
export type Payee = {
  beneficiary?: string; method?: PayMethod;
  bankName?: string; accountNo?: string; swift?: string; bankAddress?: string;
  /** Alipay / WeChat: the account, the supplier's payment code (a file of the order), or both. */
  walletId?: string; qrFileId?: string;
};
export type SupplierPay = Payee & { amount?: number; currency: (typeof PAY_CURRENCIES)[number] };

const SWIFT = /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/;
const text = (max: number) => z.string().trim().max(max).optional().transform((v) => v || undefined);
const code = (max: number) => z.string().trim().max(max).optional().transform((v) => v?.replace(/\s+/g, '').toUpperCase() || undefined);
const method = z.enum(PAY_METHODS).optional();
const qr = z.string().uuid().optional();
const amount = z.coerce.number().min(0).max(1e10).optional();

export const payeeShape = {
  beneficiary: text(200), method, bankName: text(200), accountNo: code(60), swift: code(11), bankAddress: text(2000), walletId: text(120), qr,
  amount, currency: z.enum(PAY_CURRENCIES).default('USD'),
};
type PayeeInput = { beneficiary?: string; method?: PayMethod; bankName?: string; accountNo?: string; swift?: string; bankAddress?: string; walletId?: string; qr?: string; amount?: number; currency: SupplierPay['currency'] };

/** The same fields on the shipping form, each name starting with `sp_`. */
export const shippingPayeeShape = {
  paySupplier: z.enum(['yes', 'no']).default('no'),
  sp_beneficiary: payeeShape.beneficiary, sp_method: method, sp_bankName: payeeShape.bankName, sp_accountNo: payeeShape.accountNo, sp_swift: payeeShape.swift,
  sp_bankAddress: payeeShape.bankAddress, sp_walletId: payeeShape.walletId, sp_qr: qr, sp_amount: amount, sp_currency: payeeShape.currency,
};
export const shippingPayee = (v: Record<string, unknown>) =>
  Object.fromEntries(Object.keys(payeeShape).map((k) => [k, v[`sp_${k}`]])) as unknown as PayeeInput;

type Need = (cond: boolean, path: string, code: string) => void;
export const isWallet = (m?: string) => m === 'alipay' || m === 'wechat';

/** `complete`: the request is being sent, so nothing may be missing. `at` turns a field into its name on the form. */
export function checkPayee(v: PayeeInput, need: Need, complete: boolean, at = (f: string) => f) {
  if (v.swift) need(SWIFT.test(v.swift), at('swift'), 'swiftFormat');
  if (!complete) return;
  need(!!v.beneficiary, at('beneficiary'), 'beneficiary');
  need(!!v.method, at('method'), 'method');
  if (v.method === 'bank') {
    need(!!v.bankName, at('bankName'), 'bankName');
    need(!!v.accountNo, at('accountNo'), 'accountNo');
    need(!!v.swift, at('swift'), 'swift');
  }
  if (isWallet(v.method)) need(!!(v.walletId || v.qr), at('walletId'), 'walletId');
  need(!!v.amount && v.amount > 0, at('amount'), 'amount');
}

/** What is saved: only the answers of the chosen method. `qrFileId` is the uploaded code after its owner was checked. */
export function payeeOf(v: PayeeInput, qrFileId?: string): SupplierPay {
  const bank = v.method === 'bank', wallet = isWallet(v.method);
  return {
    beneficiary: v.beneficiary, method: v.method,
    bankName: bank ? v.bankName : undefined, accountNo: bank ? v.accountNo : undefined, swift: bank ? v.swift : undefined, bankAddress: bank ? v.bankAddress : undefined,
    walletId: wallet ? v.walletId : undefined, qrFileId: wallet ? qrFileId : undefined,
    amount: v.amount, currency: v.currency,
  };
}

/** Keys of the answers still missing on a saved draft. */
export function payeeMissing(d: Partial<SupplierPay>): string[] {
  const miss: string[] = [];
  if (!d.beneficiary) miss.push('beneficiary');
  if (!d.method) miss.push('method');
  if (d.method === 'bank' && !(d.bankName && d.accountNo && d.swift)) miss.push('bank');
  if (isWallet(d.method) && !d.walletId && !d.qrFileId) miss.push('walletId');
  if (!d.amount) miss.push('amount');
  return miss;
}

/** The supplier payment asked for on a shipping request, if any (orders.details.supplierPay). */
export const supplierPayOf = (details: unknown): SupplierPay | null =>
  (details && typeof details === 'object' ? (details as { supplierPay?: SupplierPay }).supplierPay : undefined) ?? null;
