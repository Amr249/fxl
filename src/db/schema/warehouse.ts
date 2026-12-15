import { index, integer, numeric, pgTable, serial, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { customers } from './auth';
import { shipments } from './orders';
import { purchaseItems } from './requests';
import { warehouseReceipts } from './services';
import { files } from './support';

// China warehouse operations: consolidation batches, item lines of a receipt, and the stage a receipt photo was taken at.

/** Several in-warehouse receipts of one customer (possibly from different orders) grouped by staff to ship together. */
export const warehouseConsolidations = pgTable(
  'warehouse_consolidations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    batchNo: text('batch_no').notNull().unique(), // CB-2612-0001
    customerId: uuid('customer_id').notNull().references(() => customers.id),
    totalCartons: integer('total_cartons').notNull().default(0), // computed from the receipts when the batch is made
    totalWeightKg: numeric('total_weight_kg', { precision: 12, scale: 2 }).notNull().default('0'),
    totalCbm: numeric('total_cbm', { precision: 12, scale: 3 }).notNull().default('0'),
    note: text('note'),
    status: text('status').notNull().default('open'), // open | shipped
    shipmentId: integer('shipment_id').references(() => shipments.id, { onDelete: 'set null' }), // set by the step that ships the batch
    createdBy: uuid('created_by'), // staff user
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('warehouse_consolidations_customer_idx').on(t.customerId, t.status)],
);

/** What was counted inside a receipt, line by line. purchaseItemId links the line to the item the customer ordered. */
export const warehouseReceiptLines = pgTable(
  'warehouse_receipt_lines',
  {
    id: serial('id').primaryKey(),
    receiptId: uuid('receipt_id').notNull().references(() => warehouseReceipts.id, { onDelete: 'cascade' }),
    purchaseItemId: integer('purchase_item_id').references(() => purchaseItems.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    qty: integer('qty').notNull().default(0), // received
    condition: text('condition').notNull().default('ok'), // ok | damaged | short
    note: text('note'),
  },
  (t) => [index('warehouse_receipt_lines_receipt_idx').on(t.receiptId), index('warehouse_receipt_lines_item_idx').on(t.purchaseItemId)],
);

/** Stage of a receipt photo. A receipt photo (files.ref_type = warehouse_receipt) without a row here was taken on arrival. */
export const warehouseReceiptPhotos = pgTable(
  'warehouse_receipt_photos',
  {
    fileId: uuid('file_id').primaryKey().references(() => files.id, { onDelete: 'cascade' }),
    receiptId: uuid('receipt_id').notNull().references(() => warehouseReceipts.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull().default('received'), // received | before_packing | after_packing
  },
  (t) => [index('warehouse_receipt_photos_receipt_idx').on(t.receiptId)],
);
