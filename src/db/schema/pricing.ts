import { boolean, date, index, numeric, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { staffUsers } from './support';

// Container price board (replaces the Excel sheet "تحديث أسعار الحاويات"): one row per sailing.
// Ports hold a code from modules/pricing/ports.ts when the name is known, otherwise the text as typed.
// No history table: every change writes an audit row (entity 'price_trip') with the changed fields.
export const priceTrips = pgTable('price_trips', {
  id: uuid('id').primaryKey().defaultRandom(),
  destPort: text('dest_port').notNull(),
  loadPort: text('load_port').notNull(),
  carrier: text('carrier').notNull(), // shipping line: PIL, CUL, CMA, MSC...
  departOn: date('depart_on').notNull(), // calendar days in Saudi Arabia; before today = expired
  arriveOn: date('arrive_on'),
  price20: numeric('price_20', { precision: 12, scale: 2 }), // 20GP
  price20Cur: text('price_20_cur').notNull().default('USD'), // USD | CNY | SAR | SDG
  price40: numeric('price_40', { precision: 12, scale: 2 }), // 40HQ
  price40Cur: text('price_40_cur').notNull().default('USD'),
  acdFee: numeric('acd_fee', { precision: 12, scale: 2 }),
  acdCur: text('acd_cur').notNull().default('CNY'),
  truckingFee: numeric('trucking_fee', { precision: 12, scale: 2 }),
  truckingCur: text('trucking_cur').notNull().default('CNY'),
  portFee: numeric('port_fee', { precision: 12, scale: 2 }),
  portCur: text('port_cur').notNull().default('CNY'),
  hidden: boolean('hidden').notNull().default(false),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid('updated_by').references(() => staffUsers.id),
}, (t) => [index('price_trips_hidden_depart_idx').on(t.hidden, t.departOn)]);
