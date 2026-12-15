import { boolean, integer, jsonb, numeric, pgTable, serial, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { addresses, customers } from './auth';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { containers } from './containers';
import { shipmentStatuses } from './custom';

export const orders = pgTable('orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderNo: text('order_no').notNull().unique(), // FXL-SH-240001
  customerId: uuid('customer_id').notNull().references(() => customers.id),
  type: text('type').notNull(), // see ORDER_TYPES in modules/orders/schema.ts
  status: text('status').notNull().default('draft'), // see modules/orders/machine.ts
  addressId: uuid('address_id').references(() => addresses.id),
  notes: text('notes'),
  details: jsonb('details'), // answers for request types without their own table (sourcing, inspection, supplier_payment, visit, car, equipment)
  prohibitedAck: boolean('prohibited_ack').notNull().default(false), // customer confirmed they checked the prohibited-goods list
  submittedAt: timestamp('submitted_at', { withTimezone: true }),
  idempotencyKey: text('idempotency_key').unique(),
  // internal system
  createdByStaffId: uuid('created_by_staff_id'), // set when a sales employee entered the order on the customer's behalf
  assignedStaffId: uuid('assigned_staff_id'), // operations employee the order was handed to
  handoffDept: text('handoff_dept'), // shipping | purchasing
  handoffNote: text('handoff_note'),
  handoffAt: timestamp('handoff_at', { withTimezone: true }),
  handoffBy: uuid('handoff_by'),
  costTotal: numeric('cost_total', { precision: 14, scale: 2 }), // direct costs of the order, in the invoice currency; empty until recorded
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const shippingDetails = pgTable('shipping_details', {
  orderId: uuid('order_id').primaryKey().references(() => orders.id, { onDelete: 'cascade' }),
  // nullable: a draft may be saved before every answer is given
  cnCityId: integer('cn_city_id'),
  destCountry: text('dest_country').notNull().default('SA'),
  destCityId: integer('dest_city_id'),
  mode: text('mode'), // sea | air
  seaMethod: text('sea_method'), // lcl | fcl
  delivery: text('delivery'), // door | port | airport
  portId: integer('port_id'),
  isConsolidation: boolean('is_consolidation').notNull().default(false),
  supplierCount: integer('supplier_count').notNull().default(1),
  packingMethod: text('packing_method'), // manual | files | template | contact
  cargoDescription: text('cargo_description'),
});

export const orderContainers = pgTable('order_containers', {
  id: serial('id').primaryKey(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  type: text('type').notNull(), // 20GP | 40GP | 40HC | 45HC
  qty: integer('qty').notNull(),
});

export const orderSuppliers = pgTable('order_suppliers', {
  id: serial('id').primaryKey(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  phoneWechat: text('phone_wechat'),
  notes: text('notes'),
});

export const orderStatusHistory = pgTable('order_status_history', {
  id: serial('id').primaryKey(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  fromStatus: text('from_status'),
  toStatus: text('to_status').notNull(),
  actor: text('actor').notNull(), // customer | staff | system
  actorId: uuid('actor_id'),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const quotes = pgTable('quotes', {
  id: serial('id').primaryKey(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  version: integer('version').notNull().default(1),
  currency: text('currency').notNull().default('USD'),
  total: numeric('total', { precision: 14, scale: 2 }).notNull(),
  validUntil: timestamp('valid_until', { withTimezone: true }),
  status: text('status').notNull().default('sent'), // sent | accepted | rejected | expired
  rejectReason: text('reject_reason'),
  notes: text('notes'), // shown to the customer
  respondedAt: timestamp('responded_at', { withTimezone: true }),
  sentBy: uuid('sent_by'), // staff user
  // discount approval: a quote below the list price waits for management before it reaches the customer
  listTotal: numeric('list_total', { precision: 14, scale: 2 }), // price before the discount
  discount: numeric('discount', { precision: 14, scale: 2 }).notNull().default('0'),
  approval: text('approval').notNull().default('none'), // none | pending | approved | rejected
  approvalNote: text('approval_note'),
  approvedBy: uuid('approved_by'),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  // sale-price change: set when a non-admin priced below the previous quote the customer received (its total before discount); needs approval like a discount
  baseTotal: numeric('base_total', { precision: 14, scale: 2 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const shipments = pgTable('shipments', {
  id: serial('id').primaryKey(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  trackingNo: text('tracking_no').notNull().unique(),
  containerNo: text('container_no'),
  blNo: text('bl_no'),
  carrier: text('carrier'),
  mode: text('mode'), // sea | air | land
  trackingUrl: text('tracking_url'), // carrier page
  providerRef: text('provider_ref'), // tracking API id
  stage: text('stage').notNull().default('awaiting'), // see modules/shipments/stages.ts
  eta: timestamp('eta', { withTimezone: true }),
  cbm: numeric('cbm', { precision: 10, scale: 3 }),
  weightKg: numeric('weight_kg', { precision: 10, scale: 2 }),
  containerId: uuid('container_id').references((): AnyPgColumn => containers.id, { onDelete: 'set null' }), // the sea container it rides in (modules/containers)
  containerTracking: text('container_tracking'), // shown to the customer: container number + '-' + last four digits of their mobile
  createdByStaffId: uuid('created_by_staff_id'), // the employee who created the shipment
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const shipmentEvents = pgTable('shipment_events', {
  id: serial('id').primaryKey(),
  shipmentId: integer('shipment_id').notNull().references(() => shipments.id, { onDelete: 'cascade' }),
  stage: text('stage').notNull(),
  statusId: integer('status_id').references(() => shipmentStatuses.id), // owner-added status under the stage, if one was chosen
  location: text('location'),
  note: text('note'),
  source: text('source').notNull().default('manual'), // manual | api
  occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
});
