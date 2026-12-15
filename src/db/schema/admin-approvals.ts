import { index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { orders } from './orders';

// Requests that wait for the owner's decision and have no row of their own elsewhere.
// Discounts and sale-price changes live on the quote (quotes.approval), expenses on the entry (fin_entries.status).
export const approvalRequests = pgTable('approval_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  kind: text('kind').notNull(), // credit_sale
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  requestedBy: uuid('requested_by').notNull(), // staff user
  reason: text('reason').notNull(),
  days: integer('days'), // credit_sale: days the customer may pay within
  status: text('status').notNull().default('pending'), // pending | approved | rejected
  decisionNote: text('decision_note'),
  decidedBy: uuid('decided_by'),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('approval_requests_status_idx').on(t.status, t.kind), index('approval_requests_order_idx').on(t.orderId)]);
