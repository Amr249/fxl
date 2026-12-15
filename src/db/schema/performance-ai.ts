import { jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { staffUsers } from './support';

export type StaffAiReview = { summary: string; strengths: string[]; weaknesses: string[]; suggestions: string[] };

// AI performance analysis of an employee (advisory, management only): the last answer per employee and month.
// The model is given numbers only; see modules/performance/ai.ts.
export const staffAiReviews = pgTable('staff_ai_reviews', {
  id: uuid('id').primaryKey().defaultRandom(),
  staffId: uuid('staff_id').notNull().references(() => staffUsers.id, { onDelete: 'cascade' }),
  month: text('month').notNull(), // 'YYYY-MM', a Saudi calendar month
  locale: text('locale').notNull(), // language the answer was written in: ar | en
  result: jsonb('result').$type<StaffAiReview>().notNull(),
  model: text('model'), // the model the provider reports having answered
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  createdBy: uuid('created_by').references(() => staffUsers.id),
}, (t) => [uniqueIndex('staff_ai_reviews_staff_month_uq').on(t.staffId, t.month)]);
