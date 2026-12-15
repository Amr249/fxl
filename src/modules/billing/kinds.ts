// Shared by server and client code (no 'server-only' here).

/** What an invoice is for. A purchase-on-behalf operation gets two: `purchase` (products + commission) and `shipping`. */
export const INVOICE_KINDS = ['shipping', 'purchase', 'other'] as const;
export type InvoiceKind = (typeof INVOICE_KINDS)[number];
export const isInvoiceKind = (v: unknown): v is InvoiceKind => (INVOICE_KINDS as readonly string[]).includes(String(v));

/** Kind of the invoice issued from a quote, from the order type (modules/orders/schema.ts ORDER_TYPES). */
export const kindForOrderType = (type: string): InvoiceKind => (type === 'purchase' ? 'purchase' : type === 'shipping' ? 'shipping' : 'other');

/** How a customer pays FXL and uploads the proof: the payment stays `pending` until the accountant confirms it. */
export const RECEIPT_METHODS = ['bank_transfer', 'wechat', 'alipay'] as const;
export type ReceiptMethod = (typeof RECEIPT_METHODS)[number];
export const isReceiptMethod = (v: unknown): v is ReceiptMethod => (RECEIPT_METHODS as readonly string[]).includes(String(v));

/** What staff see: a draft is either waiting for the accountant, or approved and ready to be sent to the customer. */
export const staffStatus = (i: { status: string; approvedAt: Date | null }) => (i.status === 'draft' && i.approvedAt ? 'approved' : i.status);

/** Currencies an invoice may be in (the accountant's currencies, modules/finance/fx.ts CURRENCIES). */
export const INVOICE_CURRENCIES = ['USD', 'CNY', 'SAR', 'SDG'] as const;
export type InvoiceCurrency = (typeof INVOICE_CURRENCIES)[number];
