import { boolean, index, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const customers = pgTable('customers', {
  id: uuid('id').primaryKey().defaultRandom(),
  accountCode: text('account_code').notNull().unique(),
  fullName: text('full_name').notNull(),
  email: text('email').unique(), // stored lower-case; empty for a customer a sales employee added from WhatsApp
  phone: text('phone').notNull().unique(), // E.164 without spaces, e.g. +966547014904
  country: text('country').notNull(), // ISO-2: SA, SD, …
  companyName: text('company_name'),
  locale: text('locale').notNull().default('ar'),
  otpChannel: text('otp_channel').notNull().default('whatsapp'), // whatsapp | email
  emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
  phoneVerifiedAt: timestamp('phone_verified_at', { withTimezone: true }),
  status: text('status').notNull().default('active'), // active | blocked
  // sign-in password (PBKDF2, see lib/password). Empty for an older account or one staff added: the customer sets it with a code.
  passwordHash: text('password_hash'),
  failedLogins: integer('failed_logins').notNull().default(0),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  notifyWhatsapp: boolean('notify_whatsapp').notNull().default(true), // order / shipment updates
  notifyEmail: boolean('notify_email').notNull().default(true),
  // CRM (sales and customer service panel)
  source: text('source').notNull().default('portal'), // portal | whatsapp | website | social | referral | other
  stage: text('stage').notNull().default('new'), // new | replied | quote_sent | follow_up | confirmed | not_serious
  seriousness: text('seriousness'), // serious | not_serious
  ownerId: uuid('owner_id'), // staff_users.id of the responsible sales employee
  followUpAt: timestamp('follow_up_at', { withTimezone: true }),
  // AI seriousness score (advisory; never changes `seriousness` or `stage`). See modules/ai-score.
  aiScore: integer('ai_score'), // 0–100
  aiReasons: jsonb('ai_reasons').$type<string[]>(),
  aiNextStep: text('ai_next_step'),
  aiScoredAt: timestamp('ai_scored_at', { withTimezone: true }),
  aiModel: text('ai_model'), // the model the provider reports having answered
  aiLocale: text('ai_locale'), // language the reasons were written in: ar | en
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const otpCodes = pgTable(
  'otp_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    identifier: text('identifier').notNull(), // what the customer typed, normalised
    destination: text('destination'), // where the code went (phone or email); null = nothing sent (unknown account)
    channel: text('channel').notNull(), // whatsapp | email
    purpose: text('purpose').notNull(), // signup | login (old) | reset | staff | verify
    customerId: uuid('customer_id').references(() => customers.id),
    staffId: uuid('staff_id'), // staff console sign-in (purpose = staff)
    codeHash: text('code_hash').notNull(),
    payload: jsonb('payload'), // sign-up details until the code is confirmed
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    ip: text('ip'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('otp_identifier_idx').on(t.identifier, t.createdAt)],
);

export const sessions = pgTable('sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  customerId: uuid('customer_id').notNull().references(() => customers.id),
  tokenHash: text('token_hash').notNull().unique(),
  userAgent: text('user_agent'),
  ip: text('ip'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
});

export const addresses = pgTable('addresses', {
  id: uuid('id').primaryKey().defaultRandom(),
  customerId: uuid('customer_id').notNull().references(() => customers.id),
  country: text('country').notNull(), // SA | SD | …
  label: text('label'),
  recipientName: text('recipient_name').notNull(),
  phone: text('phone').notNull(),
  region: text('region'),
  cityId: integer('city_id'),
  district: text('district'),
  street: text('street'),
  buildingNo: text('building_no'),
  additionalNo: text('additional_no'),
  postalCode: text('postal_code'),
  shortAddress: text('short_address'), // KSA: 4 letters + 4 digits
  addressText: text('address_text'), // Sudan and others: free form
  mapUrl: text('map_url'),
  isDefault: boolean('is_default').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Password reset by an emailed link (customers and staff). Only the token's hash is kept; the link works once
 * and for a short time. `kind` says which table `accountId` points to.
 */
export const passwordResets = pgTable(
  'password_resets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    kind: text('kind').notNull(), // customer | staff
    accountId: uuid('account_id').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    ip: text('ip'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('password_resets_account_idx').on(t.kind, t.accountId, t.createdAt)],
);
