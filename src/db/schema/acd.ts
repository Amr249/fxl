import { index, numeric, pgTable, serial, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { orders } from './orders';
import { staffUsers } from './support';

/**
 * ACD certificate (Advance Cargo Declaration) for orders going to Sudan: one per order (modules/acd).
 * `by` is who obtains it. The declared values and the certificate number are locked once approved (lockedAt);
 * only management unlocks them, which returns the status to 'submitted'.
 */
export const acdCertificates = pgTable('acd_certificates', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id').notNull().unique().references(() => orders.id, { onDelete: 'cascade' }),
  by: text('by').notNull(), // customer | fxl
  status: text('status').notNull().default('pending'), // pending | documents | submitted | approved | rejected
  certificateNo: text('certificate_no'),
  goodsValue: numeric('goods_value', { precision: 14, scale: 2 }),
  freightValue: numeric('freight_value', { precision: 14, scale: 2 }),
  currency: text('currency').notNull().default('USD'),
  assigneeId: uuid('assignee_id').references(() => staffUsers.id), // the operations employee handling the certificate
  note: text('note'), // internal, never shown to the customer
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  approvedBy: uuid('approved_by').references(() => staffUsers.id),
  lockedAt: timestamp('locked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('acd_certificates_status_idx').on(t.status)]);

/** Every change of a purchase order's stage (purchase_details.purchase_stage), newest last. by null = the system. */
export const purchaseStageHistory = pgTable('purchase_stage_history', {
  id: serial('id').primaryKey(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  stage: text('stage').notNull(), // at_factory | preparing | ready | sent_to_warehouse | received
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  by: uuid('by').references(() => staffUsers.id),
  note: text('note'),
}, (t) => [index('purchase_stage_history_order_idx').on(t.orderId, t.at)]);
