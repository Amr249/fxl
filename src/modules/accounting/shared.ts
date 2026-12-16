// Constants shared by server code and client forms (no database access here).

export const ACCOUNT_TYPES = ['asset', 'liability', 'equity', 'revenue', 'expense'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];
export const isAccountType = (v: string): v is AccountType => (ACCOUNT_TYPES as readonly string[]).includes(v);

/** Same list as `CURRENCIES` in modules/finance/fx.ts (that file is server-only). */
export const CUR = ['USD', 'CNY', 'SAR', 'SDG'] as const;
export const CASH_COUNTRIES = ['SA', 'CN', 'SD'] as const;

/** Where a journal entry came from. `reversal` cancels another entry. */
export const SOURCES = ['manual', 'invoice', 'payment', 'entry', 'supplier_payment', 'voucher', 'transfer', 'reversal'] as const;
export type Source = (typeof SOURCES)[number];

/** Accounts the automatic entries post to. */
export const SYSTEM_KEYS = [
  'cash_main', 'receivable', 'transfers_in_transit', 'payables', 'equity_opening', 'revenue_shipping', 'revenue_purchase', 'revenue_other',
  'shipping_costs', 'supplier_costs', 'general_expenses', 'fx_difference',
] as const;
export type SystemKey = (typeof SYSTEM_KEYS)[number];

/** Assets and expenses grow on the debit side; liabilities, equity and revenues on the credit side. */
export const debitNature = (type: string) => type === 'asset' || type === 'expense';
/** Balance of an account in its natural direction. */
export const natural = (type: string, debit: number, credit: number) => (debitNature(type) ? debit - credit : credit - debit);

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
export const isMonth = (v: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
export const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
/** Last day (YYYY-MM-DD) of a month given as YYYY-MM. */
export const monthEnd = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);

export type AccountRow = {
  id: string; code: string; nameAr: string; nameEn: string; type: string; parentId: string | null; isCash: boolean;
  currency: string | null; country: string | null; systemKey: string | null; active: boolean;
};
export const accountName = (a: { nameAr: string; nameEn: string }, locale: string) => (locale !== 'ar' ? a.nameEn : a.nameAr);
