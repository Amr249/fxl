import { boolean, date, index, integer, jsonb, pgTable, primaryKey, serial, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { customers } from './auth';
import { orders, shipments } from './orders';
import { staffUsers } from './support';

// Projects group staff tasks. Members see the project and its tasks; management creates and archives projects.
export const taskProjects = pgTable('task_projects', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  description: text('description'),
  ownerId: uuid('owner_id').notNull().references(() => staffUsers.id),
  startOn: date('start_on'),
  endOn: date('end_on'),
  status: text('status').notNull().default('active'), // active | on_hold | done | archived
  createdBy: uuid('created_by').references(() => staffUsers.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const taskProjectMembers = pgTable('task_project_members', {
  projectId: uuid('project_id').notNull().references(() => taskProjects.id, { onDelete: 'cascade' }),
  staffId: uuid('staff_id').notNull().references(() => staffUsers.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.projectId, t.staffId] }), index('task_project_members_staff_idx').on(t.staffId)]);

// Internal tasks for FXL staff. kind 'follow_up' is kept by the system: one open task per customer follow-up
// (modules/tasks/auto.ts); its title is empty and shown from the dictionary and the customer's name.
// "Open" everywhere means status <> 'done' (todo, in_progress, waiting).
export const staffTasks = pgTable('staff_tasks', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: text('title').notNull(),
  note: text('note'),
  assigneeId: uuid('assignee_id').notNull().references(() => staffUsers.id),
  createdBy: uuid('created_by').references(() => staffUsers.id), // null = created by the system
  customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'cascade' }),
  orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
  shipmentId: integer('shipment_id').references(() => shipments.id, { onDelete: 'set null' }),
  projectId: uuid('project_id').references(() => taskProjects.id, { onDelete: 'set null' }),
  kind: text('kind').notNull().default('manual'), // manual | follow_up | acd (one open task per ACD certificate, modules/acd/service.ts) | container_prep | warehouse_incomplete | warehouse_waybill
  priority: text('priority').notNull().default('normal'), // low | normal | high | urgent
  startOn: date('start_on'), // a calendar day in Saudi Arabia
  dueOn: date('due_on').notNull(), // a calendar day in Saudi Arabia
  status: text('status').notNull().default('todo'), // todo | in_progress | waiting | done
  repeat: text('repeat').notNull().default('none'), // none | daily | weekly | monthly: closing the task opens the next one
  nextTaskId: uuid('next_task_id').references((): AnyPgColumn => staffTasks.id, { onDelete: 'set null' }), // the occurrence opened when this repeating task was closed
  batchId: uuid('batch_id'), // one task given to several employees: every copy carries the same batch id
  doneAt: timestamp('done_at', { withTimezone: true }),
  doneBy: uuid('done_by').references(() => staffUsers.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(), // last change by a person (status, fields, checklist, comment, file)
}, (t) => [
  index('staff_tasks_assignee_idx').on(t.assigneeId, t.status, t.dueOn),
  index('staff_tasks_customer_idx').on(t.customerId),
  index('staff_tasks_project_idx').on(t.projectId),
  index('staff_tasks_due_idx').on(t.dueOn),
  index('staff_tasks_batch_idx').on(t.batchId),
]);

export const taskLabels = pgTable('task_labels', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  color: text('color').notNull().default('#6b21a8'), // #rrggbb
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const taskLabelLinks = pgTable('task_label_links', {
  taskId: uuid('task_id').notNull().references(() => staffTasks.id, { onDelete: 'cascade' }),
  labelId: uuid('label_id').notNull().references(() => taskLabels.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.taskId, t.labelId] }), index('task_label_links_label_idx').on(t.labelId)]);

export const taskChecklistItems = pgTable('task_checklist_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  taskId: uuid('task_id').notNull().references(() => staffTasks.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  done: boolean('done').notNull().default(false),
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('task_checklist_task_idx').on(t.taskId, t.position)]);

export const taskComments = pgTable('task_comments', {
  id: uuid('id').primaryKey().defaultRandom(),
  taskId: uuid('task_id').notNull().references(() => staffTasks.id, { onDelete: 'cascade' }),
  authorId: uuid('author_id').notNull().references(() => staffUsers.id),
  body: text('body').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('task_comments_task_idx').on(t.taskId, t.createdAt)]);

// Files of a task, in the files bucket under "tasks/": served only by /api/staff/tasks/attachment/[id], which checks who may see the task.
export const taskAttachments = pgTable('task_attachments', {
  id: uuid('id').primaryKey().defaultRandom(),
  taskId: uuid('task_id').notNull().references(() => staffTasks.id, { onDelete: 'cascade' }),
  key: text('key').notNull(),
  name: text('name').notNull(),
  mime: text('mime').notNull(),
  size: integer('size').notNull(),
  uploadedBy: uuid('uploaded_by').notNull().references(() => staffUsers.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('task_attachments_task_idx').on(t.taskId)]);

// Who changed what and when on a task. kind: created | status | assignee | dates | priority | edited | checklist | comment | attachment | repeat
export const taskActivity = pgTable('task_activity', {
  id: serial('id').primaryKey(),
  taskId: uuid('task_id').notNull().references(() => staffTasks.id, { onDelete: 'cascade' }),
  actorId: uuid('actor_id').references(() => staffUsers.id), // null = the system
  kind: text('kind').notNull(),
  detail: jsonb('detail'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('task_activity_task_idx').on(t.taskId, t.id)]);

// The staff bell: in-app only, nothing is sent outside. type: task.assigned | task.comment | task.due_tomorrow | task.overdue
// dedupe_key keeps a reminder from being written twice for the same task, event and due day.
export const staffNotifications = pgTable('staff_notifications', {
  id: serial('id').primaryKey(),
  staffId: uuid('staff_id').notNull().references(() => staffUsers.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  taskId: uuid('task_id').references(() => staffTasks.id, { onDelete: 'cascade' }),
  payload: jsonb('payload'),
  dedupeKey: text('dedupe_key'),
  readAt: timestamp('read_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('staff_notifications_staff_idx').on(t.staffId, t.readAt, t.id), uniqueIndex('staff_notifications_dedupe_idx').on(t.dedupeKey)]);
