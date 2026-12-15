import { integer, jsonb, pgTable, serial, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { customers } from './auth';

// Reference data: cities and ports (seeded, editable by staff later)
export const cities = pgTable('cities', {
  id: serial('id').primaryKey(),
  country: text('country').notNull(), // CN | SA | SD | AE | QA | KW | OM
  region: text('region'),
  regionEn: text('region_en'),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
});

export const ports = pgTable('ports', {
  id: serial('id').primaryKey(),
  country: text('country').notNull(),
  kind: text('kind').notNull(), // sea | air | dry
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  code: text('code'),
});

// In-app bell
export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  customerId: uuid('customer_id').notNull().references(() => customers.id),
  type: text('type').notNull(),
  payload: jsonb('payload'),
  readAt: timestamp('read_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// Transactional outbox: written with the change, sent by a job (WhatsApp / email)
export const outbox = pgTable('outbox', {
  id: serial('id').primaryKey(),
  event: text('event').notNull(),
  payload: jsonb('payload').notNull(),
  channel: text('channel').notNull(), // whatsapp | email | staff
  status: text('status').notNull().default('pending'), // pending | sent | failed
  attempts: integer('attempts').notNull().default(0),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
