import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { customers } from './auth';
import { staffUsers } from './support';

// The store: a catalogue only. No prices, no cart, no payment: a product is ordered by asking for a quote.
// Only management edits it; the website and the customer portal show what is not hidden.

export type StoreSpec = { group?: string; label: string; value: string }; // one line of a product's specification table
export type StoreText = { ar: string; en?: string; zh?: string }; // Arabic is required, the other languages fall back to it

export const storeCategories = pgTable('store_categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull(), // latin, used in addresses: heavy-equipment
  name: jsonb('name').$type<StoreText>().notNull(),
  sort: integer('sort').notNull().default(0),
  hidden: boolean('hidden').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex('store_categories_slug_idx').on(t.slug)]);

export const storeProducts = pgTable('store_products', {
  id: uuid('id').primaryKey().defaultRandom(),
  categoryId: uuid('category_id').notNull().references(() => storeCategories.id),
  slug: text('slug').notNull(), // latin, used in addresses: shantui-se220lc
  name: jsonb('name').$type<StoreText>().notNull(),
  summary: jsonb('summary').$type<StoreText>(), // one or two sentences under the name
  brand: text('brand'), // Shantui, LiuGong...
  model: text('model'), // SE220LC, SD22...
  features: jsonb('features').$type<{ ar: string[]; en?: string[] }>(), // short selling points
  specs: jsonb('specs').$type<{ ar: StoreSpec[]; en?: StoreSpec[] }>(), // the specification table
  // Pictures, first one is the cover. Each is an address the browser can load without signing in:
  // "/brand/store/x.jpg" (shipped with the app, in public/brand/store) or "/api/public/store/image/<file id>" (uploaded by management to R2).
  images: jsonb('images').$type<string[]>().notNull().default([]),
  catalogUrl: text('catalog_url'), // a catalogue the customer may open (PDF), in a new tab. Never a supplier's own file: those name the factory and its prices
  internalNote: text('internal_note'), // management only, never shown to customers: the supplier, the source catalogue, factory prices
  sort: integer('sort').notNull().default(0),
  hidden: boolean('hidden').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid('updated_by').references(() => staffUsers.id),
}, (t) => [uniqueIndex('store_products_slug_idx').on(t.slug), index('store_products_category_idx').on(t.categoryId, t.hidden, t.sort)]);

// A customer asks for a quote on a product from the portal. (Website visitors ask on WhatsApp, nothing is stored.)
export const storeQuoteRequests = pgTable('store_quote_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  productId: uuid('product_id').notNull().references(() => storeProducts.id),
  customerId: uuid('customer_id').notNull().references(() => customers.id),
  quantity: integer('quantity').notNull().default(1),
  note: text('note'),
  status: text('status').notNull().default('new'), // new | answered | closed
  staffNote: text('staff_note'),
  handledBy: uuid('handled_by').references(() => staffUsers.id),
  handledAt: timestamp('handled_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('store_quote_requests_status_idx').on(t.status, t.createdAt), index('store_quote_requests_customer_idx').on(t.customerId)]);
