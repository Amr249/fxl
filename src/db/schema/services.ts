import { index, integer, numeric, pgTable, serial, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { customers } from './auth';
import { orders, shipments } from './orders';

// FXL-specific services beyond the basic request types. Photos and documents are rows in `files`
// with ref_type / ref_id pointing here.

/** Goods received at FXL's China warehouse for a customer (consolidation). */
export const warehouseReceipts = pgTable(
  'warehouse_receipts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    receiptNo: text('receipt_no').notNull().unique(), // WR-2611-0001
    customerId: uuid('customer_id').notNull().references(() => customers.id),
    orderId: uuid('order_id').references(() => orders.id), // the shipping request it was shipped with
    supplierName: text('supplier_name'),
    courierTrackingNo: text('courier_tracking_no'), // domestic courier number in China
    description: text('description'),
    cartons: integer('cartons').notNull().default(1),
    weightKg: numeric('weight_kg', { precision: 10, scale: 2 }),
    cbm: numeric('cbm', { precision: 10, scale: 3 }),
    condition: text('condition').notNull().default('ok'), // ok | damaged | short
    status: text('status').notNull().default('in_stock'), // in_stock | reserved | shipped
    notes: text('notes'),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid('created_by'), // staff user
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('warehouse_receipts_customer_idx').on(t.customerId, t.status)],
);

/** Result of a quality / technical inspection (orders of type inspection, purchase, equipment). */
export const inspectionReports = pgTable('inspection_reports', {
  id: serial('id').primaryKey(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  result: text('result').notNull(), // pass | fail | partial
  summary: text('summary').notNull(),
  checkedQty: integer('checked_qty'),
  defectQty: integer('defect_qty'),
  inspectedAt: timestamp('inspected_at', { withTimezone: true }).notNull().defaultNow(),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Money FXL pays to a Chinese supplier for the customer (order type supplier_payment). */
export const supplierPayments = pgTable('supplier_payments', {
  id: serial('id').primaryKey(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
  currency: text('currency').notNull().default('CNY'), // CNY | USD
  rate: numeric('rate', { precision: 12, scale: 6 }), // customer currency per 1 unit paid
  status: text('status').notNull().default('paid'), // paid | failed
  reference: text('reference'), // bank / transfer reference
  paidAt: timestamp('paid_at', { withTimezone: true }).notNull().defaultNow(),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Damage / loss claim on a shipment. Compensation is up to 2x the shipping cost; opens 3 months after the expected delivery. */
export const claims = pgTable(
  'claims',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    claimNo: text('claim_no').notNull().unique(), // CL-2611-0001
    customerId: uuid('customer_id').notNull().references(() => customers.id),
    shipmentId: integer('shipment_id').references(() => shipments.id),
    orderId: uuid('order_id').references(() => orders.id),
    kind: text('kind').notNull(), // damage | loss
    description: text('description').notNull(),
    claimedAmount: numeric('claimed_amount', { precision: 14, scale: 2 }),
    currency: text('currency').notNull().default('SAR'),
    status: text('status').notNull().default('submitted'), // submitted | under_review | approved | rejected | paid
    decidedAmount: numeric('decided_amount', { precision: 14, scale: 2 }),
    staffNote: text('staff_note'), // shown to the customer
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('claims_customer_idx').on(t.customerId, t.createdAt)],
);
