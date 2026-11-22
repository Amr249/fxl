import { customType, index, integer, jsonb, pgTable, serial, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { customers } from './auth';
import { orders } from './orders';

// Uploaded files (local disk in development, Cloudflare R2 in production). See modules/files.
export const files = pgTable(
  'files',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    customerId: uuid('customer_id').references(() => customers.id), // owner; null = FXL-internal
    orderId: uuid('order_id').references(() => orders.id),
    kind: text('kind').notNull().default('other'), // packing | supplier_invoice | bl | certificate | receipt | product | ticket | invoice_pdf | quote | other
    storageKey: text('storage_key').notNull().unique(),
    name: text('name').notNull(),
    mime: text('mime').notNull(),
    size: integer('size').notNull(),
    uploadedBy: text('uploaded_by').notNull().default('customer'), // customer | staff
    uploaderId: uuid('uploader_id'),
    visibleToCustomer: integer('visible_to_customer').notNull().default(1), // staff can upload internal files
    refType: text('ref_type'), // optional link to another record: warehouse_receipt | inspection_report | supplier_payment | claim
    refId: text('ref_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [index('files_customer_idx').on(t.customerId, t.createdAt), index('files_order_idx').on(t.orderId)],
);

export const tickets = pgTable('tickets', {
  id: uuid('id').primaryKey().defaultRandom(),
  ticketNo: text('ticket_no').notNull().unique(), // TK-2611-0001
  customerId: uuid('customer_id').notNull().references(() => customers.id),
  orderId: uuid('order_id').references(() => orders.id),
  subject: text('subject').notNull(),
  category: text('category').notNull().default('other'), // order | shipment | billing | account | other
  status: text('status').notNull().default('open'), // open (waiting for FXL) | answered (waiting for customer) | resolved | closed
  assignedTo: uuid('assigned_to'), // staff user
  lastMessageAt: timestamp('last_message_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const ticketMessages = pgTable('ticket_messages', {
  id: serial('id').primaryKey(),
  ticketId: uuid('ticket_id').notNull().references(() => tickets.id, { onDelete: 'cascade' }),
  author: text('author').notNull(), // customer | staff
  authorId: uuid('author_id'),
  body: text('body').notNull(),
  fileId: uuid('file_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// FXL staff (ops console). Sign-in uses the same OTP flow (email or WhatsApp) with purpose = staff.
export const staffUsers = pgTable('staff_users', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  phone: text('phone').unique(),
  role: text('role').notNull().default('ops'), // admin | ops | finance | support
  status: text('status').notNull().default('active'), // active | disabled
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const staffSessions = pgTable('staff_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  staffId: uuid('staff_id').notNull().references(() => staffUsers.id),
  tokenHash: text('token_hash').notNull().unique(),
  userAgent: text('user_agent'),
  ip: text('ip'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
});

export const auditLog = pgTable('audit_log', {
  id: serial('id').primaryKey(),
  actorType: text('actor_type').notNull(), // customer | staff | system
  actorId: uuid('actor_id'),
  action: text('action').notNull(), // e.g. order.status, quote.send, invoice.issue, payment.confirm
  entity: text('entity').notNull(),
  entityId: text('entity_id').notNull(),
  diff: jsonb('diff'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

/** File contents when no object storage (R2) is configured: small deployments keep uploads in Postgres. */
export const fileBlobs = pgTable('file_blobs', {
  key: text('key').primaryKey(),
  mime: text('mime').notNull(),
  data: bytea('data').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
