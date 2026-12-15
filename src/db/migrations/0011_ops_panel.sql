CREATE TABLE "warehouse_consolidations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_no" text NOT NULL,
	"customer_id" uuid NOT NULL,
	"total_cartons" integer DEFAULT 0 NOT NULL,
	"total_weight_kg" numeric(12, 2) DEFAULT '0' NOT NULL,
	"total_cbm" numeric(12, 3) DEFAULT '0' NOT NULL,
	"note" text,
	"status" text DEFAULT 'open' NOT NULL,
	"shipment_id" integer,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "warehouse_consolidations_batch_no_unique" UNIQUE("batch_no")
);
--> statement-breakpoint
CREATE TABLE "warehouse_receipt_lines" (
	"id" serial PRIMARY KEY NOT NULL,
	"receipt_id" uuid NOT NULL,
	"purchase_item_id" integer,
	"name" text NOT NULL,
	"qty" integer DEFAULT 0 NOT NULL,
	"condition" text DEFAULT 'ok' NOT NULL,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "warehouse_receipt_photos" (
	"file_id" uuid PRIMARY KEY NOT NULL,
	"receipt_id" uuid NOT NULL,
	"kind" text DEFAULT 'received' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "acd_certificates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"by" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"certificate_no" text,
	"goods_value" numeric(14, 2),
	"freight_value" numeric(14, 2),
	"currency" text DEFAULT 'USD' NOT NULL,
	"assignee_id" uuid,
	"note" text,
	"approved_at" timestamp with time zone,
	"approved_by" uuid,
	"locked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "acd_certificates_order_id_unique" UNIQUE("order_id")
);
--> statement-breakpoint
CREATE TABLE "purchase_stage_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"order_id" uuid NOT NULL,
	"stage" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"by" uuid,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "container_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"container_id" uuid NOT NULL,
	"stage" text NOT NULL,
	"note" text,
	"eta_on" date,
	"shipments_moved" integer DEFAULT 0 NOT NULL,
	"customers_notified" integer DEFAULT 0 NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "containers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" text NOT NULL,
	"carrier" text,
	"type" text NOT NULL,
	"loading_port_id" integer,
	"arrival_port_id" integer,
	"voyage" text,
	"departure_on" date,
	"eta_on" date,
	"prep_deadline_on" date,
	"status" text DEFAULT 'warehouse' NOT NULL,
	"note" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "containers_number_unique" UNIQUE("number")
);
--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "container_id" uuid;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "container_tracking" text;--> statement-breakpoint
ALTER TABLE "purchase_details" ADD COLUMN "purchase_stage" text;--> statement-breakpoint
ALTER TABLE "purchase_details" ADD COLUMN "gate_override_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "purchase_details" ADD COLUMN "gate_override_by" uuid;--> statement-breakpoint
ALTER TABLE "purchase_items" ADD COLUMN "factory_name" text;--> statement-breakpoint
ALTER TABLE "purchase_items" ADD COLUMN "unit_price" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "purchase_items" ADD COLUMN "price_currency" text;--> statement-breakpoint
ALTER TABLE "warehouse_receipts" ADD COLUMN "for_order_id" uuid;--> statement-breakpoint
ALTER TABLE "warehouse_receipts" ADD COLUMN "condition_note" text;--> statement-breakpoint
ALTER TABLE "warehouse_receipts" ADD COLUMN "ready_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "warehouse_receipts" ADD COLUMN "ready_by" uuid;--> statement-breakpoint
ALTER TABLE "warehouse_receipts" ADD COLUMN "consolidation_id" uuid;--> statement-breakpoint
ALTER TABLE "warehouse_consolidations" ADD CONSTRAINT "warehouse_consolidations_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warehouse_consolidations" ADD CONSTRAINT "warehouse_consolidations_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warehouse_receipt_lines" ADD CONSTRAINT "warehouse_receipt_lines_receipt_id_warehouse_receipts_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."warehouse_receipts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warehouse_receipt_lines" ADD CONSTRAINT "warehouse_receipt_lines_purchase_item_id_purchase_items_id_fk" FOREIGN KEY ("purchase_item_id") REFERENCES "public"."purchase_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warehouse_receipt_photos" ADD CONSTRAINT "warehouse_receipt_photos_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warehouse_receipt_photos" ADD CONSTRAINT "warehouse_receipt_photos_receipt_id_warehouse_receipts_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."warehouse_receipts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "acd_certificates" ADD CONSTRAINT "acd_certificates_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "acd_certificates" ADD CONSTRAINT "acd_certificates_assignee_id_staff_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."staff_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "acd_certificates" ADD CONSTRAINT "acd_certificates_approved_by_staff_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."staff_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_stage_history" ADD CONSTRAINT "purchase_stage_history_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_stage_history" ADD CONSTRAINT "purchase_stage_history_by_staff_users_id_fk" FOREIGN KEY ("by") REFERENCES "public"."staff_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "container_events" ADD CONSTRAINT "container_events_container_id_containers_id_fk" FOREIGN KEY ("container_id") REFERENCES "public"."containers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "container_events" ADD CONSTRAINT "container_events_created_by_staff_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."staff_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "containers" ADD CONSTRAINT "containers_loading_port_id_ports_id_fk" FOREIGN KEY ("loading_port_id") REFERENCES "public"."ports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "containers" ADD CONSTRAINT "containers_arrival_port_id_ports_id_fk" FOREIGN KEY ("arrival_port_id") REFERENCES "public"."ports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "containers" ADD CONSTRAINT "containers_created_by_staff_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."staff_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "warehouse_consolidations_customer_idx" ON "warehouse_consolidations" USING btree ("customer_id","status");--> statement-breakpoint
CREATE INDEX "warehouse_receipt_lines_receipt_idx" ON "warehouse_receipt_lines" USING btree ("receipt_id");--> statement-breakpoint
CREATE INDEX "warehouse_receipt_lines_item_idx" ON "warehouse_receipt_lines" USING btree ("purchase_item_id");--> statement-breakpoint
CREATE INDEX "warehouse_receipt_photos_receipt_idx" ON "warehouse_receipt_photos" USING btree ("receipt_id");--> statement-breakpoint
CREATE INDEX "acd_certificates_status_idx" ON "acd_certificates" USING btree ("status");--> statement-breakpoint
CREATE INDEX "purchase_stage_history_order_idx" ON "purchase_stage_history" USING btree ("order_id","at");--> statement-breakpoint
CREATE INDEX "container_events_container_idx" ON "container_events" USING btree ("container_id","created_at");--> statement-breakpoint
CREATE INDEX "containers_status_idx" ON "containers" USING btree ("status","prep_deadline_on");--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_container_id_containers_id_fk" FOREIGN KEY ("container_id") REFERENCES "public"."containers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "warehouse_receipts" ADD CONSTRAINT "warehouse_receipts_for_order_id_orders_id_fk" FOREIGN KEY ("for_order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;