import { boolean, customType, index, integer, jsonb, numeric, pgTable, serial, text, timestamp, uuid } from 'drizzle-orm/pg-core';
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

// CRM follow-up log: what a sales employee wrote about a customer.
export const customerNotes = pgTable('customer_notes', {
  id: serial('id').primaryKey(),
  customerId: uuid('customer_id').notNull().references(() => customers.id, { onDelete: 'cascade' }),
  staffId: uuid('staff_id'),
  body: text('body').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('customer_notes_customer_idx').on(t.customerId)]);

// What happened to a customer in the CRM, with its time: the daily figures of each sales employee are counted from it.
// kind: stage (value = new stage) | serious | follow_up (a note or a new follow-up date) | assigned (value = staff id) | created
export const crmEvents = pgTable('crm_events', {
  id: serial('id').primaryKey(),
  customerId: uuid('customer_id').notNull().references(() => customers.id, { onDelete: 'cascade' }),
  staffId: uuid('staff_id'), // who did it; empty when the system did
  kind: text('kind').notNull(),
  value: text('value'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('crm_events_staff_idx').on(t.staffId, t.createdAt), index('crm_events_customer_idx').on(t.customerId)]);

// Names of the CRM stages as management renamed them. A stage with no row uses the built-in name.
export const crmStages = pgTable('crm_stages', {
  key: text('key').primaryKey(),
  labelAr: text('label_ar').notNull(),
  labelEn: text('label_en').notNull(),
});

// FXL staff (ops console). Sign-in uses the same OTP flow (email or WhatsApp) with purpose = staff.
export const staffUsers = pgTable('staff_users', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  email: text('email').unique(),
  phone: text('phone').unique(),
  username: text('username').unique(), // lowercase; sign-in name
  passwordHash: text('password_hash'),
  failedLogins: integer('failed_logins').notNull().default(0),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  teamLead: boolean('team_lead').notNull().default(false), // sales lead: sees the performance of the sales team
  commissionRate: numeric('commission_rate', { precision: 5, scale: 2 }).notNull().default('10'), // % of net profit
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
