import { boolean, integer, pgTable, primaryKey, serial, text, timestamp } from 'drizzle-orm/pg-core';

// Texts the owner edits from the console. Nothing here is required: with no rows the portal shows its built-in wording.

// Names of the shipment stages as the owner renamed them. An empty name (or no row) uses the built-in one.
export const shipmentStageLabels = pgTable('shipment_stage_labels', {
  key: text('key').primaryKey(), // one of SHIPMENT_STAGES (modules/orders/machine.ts)
  labelAr: text('label_ar').notNull().default(''),
  labelEn: text('label_en').notNull().default(''),
});

// Statuses the owner added under a stage (see modules/shipments/statuses.ts). Never deleted: hidden ones keep labelling old events.
export const shipmentStatuses = pgTable('shipment_statuses', {
  id: serial('id').primaryKey(),
  stage: text('stage').notNull(), // parent: one of SHIPMENT_STAGES
  labelAr: text('label_ar').notNull(),
  labelEn: text('label_en').notNull(),
  sort: integer('sort').notNull().default(0),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// Customer notification texts the owner changed (see modules/notify/custom.ts). An empty title or body uses the built-in one.
export const notificationTemplates = pgTable('notification_templates', {
  event: text('event').notNull(), // customer event type, e.g. shipment.stage; "_" = any other update
  locale: text('locale').notNull(), // ar | en
  title: text('title').notNull().default(''),
  body: text('body').notNull().default(''), // with {placeholder} variables
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.event, t.locale] })]);
