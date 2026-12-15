// Details for the other request types (customs, buy on behalf, domestic transport), the packing list and quote lines.
import { boolean, integer, numeric, pgTable, serial, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { orders, quotes } from './orders';

export const customsDetails = pgTable('customs_details', {
  orderId: uuid('order_id').primaryKey().references(() => orders.id, { onDelete: 'cascade' }),
  commercialName: text('commercial_name'), // importer of record (company name on the CR)
  crNumber: text('cr_number'), // commercial registration
  taxNumber: text('tax_number'), // VAT number
  exportCountry: text('export_country').notNull().default('CN'),
  importCountry: text('import_country').notNull().default('SA'),
  mode: text('mode'), // sea | air | land
  portId: integer('port_id'),
  blNo: text('bl_no'), // bill of lading / AWB if the goods are already shipped
  arrivalDate: timestamp('arrival_date', { withTimezone: true }),
  goodsDescription: text('goods_description'),
  goodsValue: numeric('goods_value', { precision: 14, scale: 2 }),
  currency: text('currency').notNull().default('USD'),
  needsDelivery: boolean('needs_delivery').notNull().default(false), // deliver after clearance
});

export const purchaseDetails = pgTable('purchase_details', {
  orderId: uuid('order_id').primaryKey().references(() => orders.id, { onDelete: 'cascade' }),
  destCountry: text('dest_country').notNull().default('SA'),
  destCityId: integer('dest_city_id'),
  budget: numeric('budget', { precision: 14, scale: 2 }),
  currency: text('currency').notNull().default('USD'),
  needShipping: boolean('need_shipping').notNull().default(true), // FXL ships it after buying
  inspection: boolean('inspection').notNull().default(false), // quality check before shipping
  // buying on behalf (modules/purchasing): empty until purchasing starts; every change is a row in purchase_stage_history
  purchaseStage: text('purchase_stage'), // at_factory | preparing | ready | sent_to_warehouse | received
  gateOverrideAt: timestamp('gate_override_at', { withTimezone: true }), // management started purchasing before the invoice was paid
  gateOverrideBy: uuid('gate_override_by'),
});

export const purchaseItems = pgTable('purchase_items', {
  id: serial('id').primaryKey(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description'), // colour, size, material, model
  productUrl: text('product_url'), // 1688 / Alibaba / Taobao link
  qty: integer('qty').notNull().default(1),
  targetPrice: numeric('target_price', { precision: 14, scale: 2 }),
  imageFileId: uuid('image_file_id'),
  notes: text('notes'),
  // filled by FXL staff while buying (modules/purchasing)
  factoryName: text('factory_name'),
  unitPrice: numeric('unit_price', { precision: 14, scale: 2 }), // the price actually paid per unit
  priceCurrency: text('price_currency'), // CNY | USD
});

export const transportDetails = pgTable('transport_details', {
  orderId: uuid('order_id').primaryKey().references(() => orders.id, { onDelete: 'cascade' }),
  country: text('country').notNull().default('SA'),
  fromCityId: integer('from_city_id'),
  toCityId: integer('to_city_id'),
  pickupAddress: text('pickup_address'),
  dropoffAddressId: uuid('dropoff_address_id'),
  dropoffText: text('dropoff_text'),
  vehicleType: text('vehicle_type'), // van | pickup | truck | trailer
  cargoDescription: text('cargo_description'),
  pieces: integer('pieces'),
  weightKg: numeric('weight_kg', { precision: 10, scale: 2 }),
  cbm: numeric('cbm', { precision: 10, scale: 3 }),
  pickupDate: timestamp('pickup_date', { withTimezone: true }),
});

// Packing list tool: one list per order, cartons (rows) with items inside.
export const packingLists = pgTable('packing_lists', {
  id: serial('id').primaryKey(),
  orderId: uuid('order_id').notNull().unique().references(() => orders.id, { onDelete: 'cascade' }),
  invoiceNo: text('invoice_no'),
  invoiceDate: timestamp('invoice_date', { withTimezone: true }),
  shipper: text('shipper'),
  consignee: text('consignee'),
  consigneeVat: text('consignee_vat'),
  totalCartons: integer('total_cartons').notNull().default(0),
  totalCbm: numeric('total_cbm', { precision: 10, scale: 3 }).notNull().default('0'),
  totalKg: numeric('total_kg', { precision: 10, scale: 2 }).notNull().default('0'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const packingCartons = pgTable('packing_cartons', {
  id: serial('id').primaryKey(),
  packingListId: integer('packing_list_id').notNull().references(() => packingLists.id, { onDelete: 'cascade' }),
  position: integer('position').notNull().default(0),
  cartons: integer('cartons').notNull().default(1), // identical cartons in this row
  grossKg: numeric('gross_kg', { precision: 10, scale: 2 }), // per carton
  lCm: numeric('l_cm', { precision: 8, scale: 1 }),
  wCm: numeric('w_cm', { precision: 8, scale: 1 }),
  hCm: numeric('h_cm', { precision: 8, scale: 1 }),
});

export const packingItems = pgTable('packing_items', {
  id: serial('id').primaryKey(),
  cartonId: integer('carton_id').notNull().references(() => packingCartons.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  hsCode: text('hs_code'),
  qty: integer('qty').notNull().default(1), // per carton
  unitPriceCny: numeric('unit_price_cny', { precision: 12, scale: 2 }),
  imageFileId: uuid('image_file_id'),
});

export const quoteLines = pgTable('quote_lines', {
  id: serial('id').primaryKey(),
  quoteId: integer('quote_id').notNull().references(() => quotes.id, { onDelete: 'cascade' }),
  labelAr: text('label_ar').notNull(),
  labelEn: text('label_en').notNull(),
  qty: numeric('qty', { precision: 12, scale: 3 }).notNull().default('1'),
  unitPrice: numeric('unit_price', { precision: 14, scale: 2 }).notNull(),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
});
