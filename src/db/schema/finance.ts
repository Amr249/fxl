import { sql } from 'drizzle-orm';
import { boolean, date, index, integer, numeric, pgTable, serial, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { customers } from './auth';
import { orders } from './orders';

// The accountant's books. One set of books, kept in US dollars (BASE currency).
// Every amount keeps its own currency, the rate of its day, and its value in dollars.

/** Rate of the day: how many US dollars one unit of `currency` is worth on `day`. Entered by the accountant. */
export const exchangeRates = pgTable('exchange_rates', {
  id: serial('id').primaryKey(),
  day: date('day').notNull(), // Saudi calendar day YYYY-MM-DD
  currency: text('currency').notNull(), // CNY | SAR | SDG (USD is always 1)
  rateUsd: numeric('rate_usd', { precision: 18, scale: 8 }).notNull(),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex('exchange_rates_day_currency').on(t.day, t.currency)]);

/** Chart of accounts. The accountant builds it; rows with `systemKey` are the ones automatic entries post to. */
export const accounts = pgTable('accounts', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: text('code').notNull().unique(), // 1100
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  type: text('type').notNull(), // asset | liability | equity | revenue | expense
  parentId: uuid('parent_id'),
  isCash: boolean('is_cash').notNull().default(false), // a cash box or a bank account
  currency: text('currency'), // cash/bank accounts: the currency they hold
  country: text('country'), // cash/bank accounts: CN | SD | SA
  systemKey: text('system_key').unique(), // receivable | revenue_shipping | revenue_purchase | revenue_other | cash_main | supplier_costs | shipping_costs | fx_difference | transfers_in_transit | equity_opening
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Journal entry (double entry). Manual, or made automatically from an invoice, a payment, an expense, a voucher or a transfer. */
export const journalEntries = pgTable('journal_entries', {
  id: uuid('id').primaryKey().defaultRandom(),
  entryNo: text('entry_no').notNull().unique(), // JE-2612-0001
  day: date('day').notNull(),
  memo: text('memo').notNull(),
  source: text('source').notNull().default('manual'), // manual | invoice | payment | entry | supplier_payment | voucher | transfer | reversal
  sourceId: text('source_id'), // id of the document it was made from
  reversedId: uuid('reversed_id'), // the entry this one cancels
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex('journal_entries_source').on(t.source, t.sourceId), index('journal_entries_day').on(t.day)]);

/** One side of a journal entry. debit/credit are in dollars; amount/currency/rate keep the original money. */
export const journalLines = pgTable('journal_lines', {
  id: serial('id').primaryKey(),
  entryId: uuid('entry_id').notNull().references(() => journalEntries.id, { onDelete: 'cascade' }),
  accountId: uuid('account_id').notNull().references(() => accounts.id),
  debit: numeric('debit', { precision: 16, scale: 2 }).notNull().default('0'),
  credit: numeric('credit', { precision: 16, scale: 2 }).notNull().default('0'),
  currency: text('currency').notNull().default('USD'),
  amount: numeric('amount', { precision: 16, scale: 2 }).notNull().default('0'), // in `currency`
  rate: numeric('rate', { precision: 18, scale: 8 }).notNull().default('1'),
  customerId: uuid('customer_id').references(() => customers.id),
  note: text('note'),
}, (t) => [index('journal_lines_account').on(t.accountId), index('journal_lines_entry').on(t.entryId)]);

/** Categories of revenues and expenses, each tied to an account of the chart. */
export const finCategories = pgTable('fin_categories', {
  id: serial('id').primaryKey(),
  kind: text('kind').notNull(), // revenue | expense
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  accountId: uuid('account_id').references(() => accounts.id),
  active: boolean('active').notNull().default(true),
});

/**
 * A revenue or an expense the accountant records. Expenses wait for the owner's approval.
 * An expense tied to a container or an order is a cost of that operation (shipping line, clearance, transport...).
 */
export const finEntries = pgTable('fin_entries', {
  id: uuid('id').primaryKey().defaultRandom(),
  entryNo: text('entry_no').notNull().unique(), // EX-2612-0001 | RV-2612-0001
  kind: text('kind').notNull(), // revenue | expense
  categoryId: integer('category_id').references(() => finCategories.id),
  costType: text('cost_type'), // operation costs only: line | clearance | transport | port | other
  containerId: uuid('container_id'),
  orderId: uuid('order_id').references(() => orders.id),
  day: date('day').notNull(),
  amount: numeric('amount', { precision: 16, scale: 2 }).notNull(),
  currency: text('currency').notNull().default('USD'),
  rate: numeric('rate', { precision: 18, scale: 8 }).notNull().default('1'),
  amountUsd: numeric('amount_usd', { precision: 16, scale: 2 }).notNull(),
  cashAccountId: uuid('cash_account_id').references(() => accounts.id), // paid from / received into
  party: text('party'), // who was paid or who paid
  description: text('description').notNull(),
  receiptFileId: uuid('receipt_file_id'),
  status: text('status').notNull().default('approved'), // pending | approved | rejected (expenses start pending)
  decidedBy: uuid('decided_by'),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  decisionNote: text('decision_note'),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('fin_entries_day').on(t.day), index('fin_entries_container').on(t.containerId), index('fin_entries_order').on(t.orderId),
  index('fin_entries_pending').on(t.kind).where(sql`${t.status} = 'pending'`), // the few rows waiting for the owner (menu badge, approvals page)
]);

/** The accountant's mark that the profit of one operation (an order) was reviewed, with the net profit seen at that moment. */
export const finProfitReviews = pgTable('fin_profit_reviews', {
  orderId: uuid('order_id').primaryKey().references(() => orders.id, { onDelete: 'cascade' }),
  reviewedBy: uuid('reviewed_by').notNull(), // staff user
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }).notNull().defaultNow(),
  note: text('note'),
  netUsd: numeric('net_usd', { precision: 16, scale: 2 }).notNull(), // net profit when it was reviewed
});

/** Money moved between two cash/bank accounts, usually between countries. Matched when the received side is confirmed. */
export const finTransfers = pgTable('fin_transfers', {
  id: uuid('id').primaryKey().defaultRandom(),
  transferNo: text('transfer_no').notNull().unique(), // TR-2612-0001
  fromAccountId: uuid('from_account_id').notNull().references(() => accounts.id),
  toAccountId: uuid('to_account_id').notNull().references(() => accounts.id),
  sentOn: date('sent_on').notNull(),
  sentAmount: numeric('sent_amount', { precision: 16, scale: 2 }).notNull(),
  sentCurrency: text('sent_currency').notNull(),
  sentRate: numeric('sent_rate', { precision: 18, scale: 8 }).notNull().default('1'),
  receivedOn: date('received_on'),
  receivedAmount: numeric('received_amount', { precision: 16, scale: 2 }),
  receivedCurrency: text('received_currency'),
  receivedRate: numeric('received_rate', { precision: 18, scale: 8 }),
  status: text('status').notNull().default('sent'), // sent | matched | mismatch
  differenceUsd: numeric('difference_usd', { precision: 16, scale: 2 }), // received minus sent, in dollars
  reference: text('reference'),
  note: text('note'),
  receiptFileId: uuid('receipt_file_id'),
  createdBy: uuid('created_by'),
  matchedBy: uuid('matched_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Receipt voucher (money in) or payment voucher (money out) on a cash/bank account. */
export const vouchers = pgTable('vouchers', {
  id: uuid('id').primaryKey().defaultRandom(),
  voucherNo: text('voucher_no').notNull().unique(), // RC-2612-0001 | PV-2612-0001
  kind: text('kind').notNull(), // receipt | payment
  cashAccountId: uuid('cash_account_id').notNull().references(() => accounts.id),
  counterAccountId: uuid('counter_account_id').notNull().references(() => accounts.id),
  customerId: uuid('customer_id').references(() => customers.id),
  day: date('day').notNull(),
  amount: numeric('amount', { precision: 16, scale: 2 }).notNull(),
  currency: text('currency').notNull(),
  rate: numeric('rate', { precision: 18, scale: 8 }).notNull().default('1'),
  amountUsd: numeric('amount_usd', { precision: 16, scale: 2 }).notNull(),
  party: text('party'),
  description: text('description').notNull(),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** A closed month: nothing dated inside it can be added or changed. */
export const finPeriods = pgTable('fin_periods', {
  month: text('month').primaryKey(), // YYYY-MM
  closedBy: uuid('closed_by'),
  closedAt: timestamp('closed_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Accountant's settings as key/value (for example the default shipping price per CBM used in invoice drafts). */
export const finSettings = pgTable('fin_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
