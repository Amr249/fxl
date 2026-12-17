import { index, integer, jsonb, pgTable, serial, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { customers } from './auth';
import { orders } from './orders';
import { tickets } from './support';

/**
 * Customer AI agent (modules/agent): one row per conversation of a customer in the portal.
 * status: ai = the agent answers | human = handed to an employee (the support ticket) | closed.
 * draft: the shipping request being prepared (the fields of the shipping form, see modules/agent/draft.ts).
 * ui: what the chat window shows under the last answer (choice buttons, upload buttons, product cards, the confirm card).
 */
export const agentChats = pgTable('agent_chats', {
  id: uuid('id').primaryKey().defaultRandom(),
  customerId: uuid('customer_id').notNull().references(() => customers.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  status: text('status').notNull().default('ai'),
  draft: jsonb('draft').$type<Record<string, unknown>>().notNull().default({}),
  ui: jsonb('ui').$type<Record<string, unknown>>().notNull().default({}),
  orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }), // the request it sent
  ticketId: uuid('ticket_id').references(() => tickets.id, { onDelete: 'set null' }), // set when handed to an employee
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('agent_chats_customer_idx').on(t.customerId, t.updatedAt), index('agent_chats_updated_idx').on(t.updatedAt)]);

/**
 * Every turn exactly as the model saw it (content = the API's content blocks, tool calls and results included), so the
 * conversation can be sent back unchanged. text = what the customer sees; empty for tool results.
 */
export const agentMessages = pgTable('agent_messages', {
  id: serial('id').primaryKey(),
  chatId: uuid('chat_id').notNull().references(() => agentChats.id, { onDelete: 'cascade' }),
  role: text('role').notNull(), // user | assistant
  content: jsonb('content').$type<unknown>().notNull(),
  text: text('text').notNull().default(''),
  model: text('model'),
  inputTokens: integer('input_tokens').notNull().default(0),
  outputTokens: integer('output_tokens').notNull().default(0),
  cacheReadTokens: integer('cache_read_tokens').notNull().default(0),
  cacheWriteTokens: integer('cache_write_tokens').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('agent_messages_chat_idx').on(t.chatId, t.id), index('agent_messages_created_idx').on(t.createdAt)]);

/** Questions the agent could not answer from FXL's information. Staff write the answer into an article and mark it done. */
export const agentGaps = pgTable('agent_gaps', {
  id: serial('id').primaryKey(),
  chatId: uuid('chat_id').references(() => agentChats.id, { onDelete: 'set null' }),
  question: text('question').notNull(),
  status: text('status').notNull().default('open'), // open | done
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('agent_gaps_status_idx').on(t.status, t.createdAt)]);

/**
 * What happens around the agent's answers, for the management dashboard (staff/agent-chats/quality):
 * kind: blocked = a message stopped by the check before the agent (guard.ts) | error = an answer that failed |
 * helper = a side call (search by meaning, reading a file, the message check), with its tokens for the cost.
 */
export const agentEvents = pgTable('agent_events', {
  id: serial('id').primaryKey(),
  chatId: uuid('chat_id').references(() => agentChats.id, { onDelete: 'set null' }),
  kind: text('kind').notNull(),
  note: text('note').notNull().default(''),
  model: text('model'),
  inputTokens: integer('input_tokens').notNull().default(0),
  outputTokens: integer('output_tokens').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('agent_events_kind_idx').on(t.kind, t.createdAt), index('agent_events_created_idx').on(t.createdAt)]);
