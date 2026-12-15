// Shared by server and client code of the accountant's module (no database access here).

export const KINDS = ['revenue', 'expense'] as const;
export type Kind = (typeof KINDS)[number];
export const ENTRY_STATUSES = ['pending', 'approved', 'rejected'] as const;
/** Operation cost types of a container or an order. */
export const COST_TYPES = ['line', 'clearance', 'transport', 'port', 'other'] as const;
export type CostType = (typeof COST_TYPES)[number];
export const TRANSFER_STATUSES = ['sent', 'matched', 'mismatch'] as const;
/** Same list as CURRENCIES in fx.ts (that file is server only). The books are in USD. */
export const MONEY_CURRENCIES = ['USD', 'CNY', 'SAR', 'SDG'] as const;
export const BASE_CURRENCY = 'USD';
