import { date, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { staffUsers } from './support';
import { ports } from './system';

// Sea containers. Several customers' shipments ride in one container: shipments.container_id points here.
// Stages are the shipment stages (modules/shipments/stages.ts); capacities per type are in modules/containers/rules.ts.
export const containers = pgTable('containers', {
  id: uuid('id').primaryKey().defaultRandom(),
  number: text('number').notNull().unique(), // container number, upper-case: MSKU1234567
  carrier: text('carrier'), // shipping line
  type: text('type').notNull(), // 20 | 40 | 40HC
  loadingPortId: integer('loading_port_id').references(() => ports.id),
  arrivalPortId: integer('arrival_port_id').references(() => ports.id),
  voyage: text('voyage'), // trip number
  departureOn: date('departure_on'), // calendar days in Saudi Arabia
  etaOn: date('eta_on'),
  prepDeadlineOn: date('prep_deadline_on'), // the container must be ready by this day; past it and not departed = late
  status: text('status').notNull().default('warehouse'), // a shipment stage
  note: text('note'),
  createdBy: uuid('created_by').references(() => staffUsers.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('containers_status_idx').on(t.status, t.prepDeadlineOn)]);

/** One row per status update of a container (the history on the container page). */
export const containerEvents = pgTable('container_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  containerId: uuid('container_id').notNull().references(() => containers.id, { onDelete: 'cascade' }),
  stage: text('stage').notNull(),
  note: text('note'),
  etaOn: date('eta_on'), // the new ETA given with the update, if any
  shipmentsMoved: integer('shipments_moved').notNull().default(0),
  customersNotified: integer('customers_notified').notNull().default(0),
  createdBy: uuid('created_by').references(() => staffUsers.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('container_events_container_idx').on(t.containerId, t.createdAt)]);
