import { boolean, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { staffUsers } from './support';

/** Staff AI assistant (modules/assistant): one row per conversation of an employee. */
export const assistantChats = pgTable('assistant_chats', {
  id: uuid('id').primaryKey().defaultRandom(),
  staffId: uuid('staff_id').notNull().references(() => staffUsers.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('assistant_chats_staff_idx').on(t.staffId, t.updatedAt)]);

/** What the employee asked and what the assistant answered. Tool results are not stored. */
export const assistantMessages = pgTable('assistant_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  chatId: uuid('chat_id').notNull().references(() => assistantChats.id, { onDelete: 'cascade' }),
  staffId: uuid('staff_id').notNull().references(() => staffUsers.id, { onDelete: 'cascade' }), // for the daily limit
  role: text('role').notNull(), // user | assistant
  content: text('content').notNull(),
  model: text('model'), // which model answered
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('assistant_messages_chat_idx').on(t.chatId, t.createdAt), index('assistant_messages_staff_idx').on(t.staffId, t.createdAt)]);

/** Company articles the assistant answers from: who we are, services, terms, prohibited goods. Written by management. */
export const assistantArticles = pgTable('assistant_articles', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  active: boolean('active').notNull().default(true), // off = the assistant does not read it
  /** Who reads it: staff = the staff assistant only | both = also the customer agent in the portal. */
  audience: text('audience').notNull().default('staff'),
  updatedBy: uuid('updated_by').references(() => staffUsers.id), // empty = came with the system
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
