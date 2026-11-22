import { integer, jsonb, numeric, pgTable, serial, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { customers } from './auth';
import { orders, quotes } from './orders';

export const invoices = pgTable('invoices', {
  id: uuid('id').primaryKey().defaultRandom(),
  invoiceNo: text('invoice_no').notNull().unique(), // INV-2611-0001
  orderId: uuid('order_id').notNull().references(() => orders.id),
  customerId: uuid('customer_id').notNull().references(() => customers.id),
  quoteId: integer('quote_id').references(() => quotes.id),
  currency: text('currency').notNull().default('SAR'),
  subtotal: numeric('subtotal', { precision: 14, scale: 2 }).notNull(),
  vatRate: numeric('vat_rate', { precision: 5, scale: 2 }).notNull().default('15'), // always 0: FXL issues no tax invoices
  vat: numeric('vat', { precision: 14, scale: 2 }).notNull().default('0'),
  total: numeric('total', { precision: 14, scale: 2 }).notNull(),
  amountPaid: numeric('amount_paid', { precision: 14, scale: 2 }).notNull().default('0'),
  status: text('status').notNull().default('unpaid'), // unpaid | partially_paid | paid | void
  dueDate: timestamp('due_date', { withTimezone: true }),
  issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  notes: text('notes'),
  waybill: jsonb('waybill'), // staff corrections to the shipment details shown on the invoice (see modules/billing/waybill.ts)
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const invoiceLines = pgTable('invoice_lines', {
  id: serial('id').primaryKey(),
  invoiceId: uuid('invoice_id').notNull().references(() => invoices.id, { onDelete: 'cascade' }),
  labelAr: text('label_ar').notNull(),
  labelEn: text('label_en').notNull(),
  qty: numeric('qty', { precision: 12, scale: 3 }).notNull().default('1'),
  unitPrice: numeric('unit_price', { precision: 14, scale: 2 }).notNull(),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
});

export const payments = pgTable('payments', {
  id: uuid('id').primaryKey().defaultRandom(),
  invoiceId: uuid('invoice_id').notNull().references(() => invoices.id),
  customerId: uuid('customer_id').notNull().references(() => customers.id),
  method: text('method').notNull(), // card | bank_transfer
  provider: text('provider'), // moyasar | tap | manual
  providerRef: text('provider_ref').unique(), // gateway payment id
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
  currency: text('currency').notNull().default('SAR'),
  status: text('status').notNull().default('pending'), // pending | paid | failed | rejected
  receiptFileId: uuid('receipt_file_id'), // bank transfer receipt
  reviewedBy: uuid('reviewed_by'), // staff user who confirmed the transfer
  reviewNote: text('review_note'),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
