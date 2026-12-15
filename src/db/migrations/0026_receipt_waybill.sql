ALTER TABLE "warehouse_receipts" ADD COLUMN "shipping_mark" text;--> statement-breakpoint
ALTER TABLE "warehouse_receipts" ADD COLUMN "mode" text;--> statement-breakpoint
ALTER TABLE "warehouse_receipts" ADD COLUMN "pieces" integer;--> statement-breakpoint
ALTER TABLE "warehouse_receipts" ADD COLUMN "contact_phone" text;--> statement-breakpoint
ALTER TABLE "warehouse_receipts" ADD COLUMN "carton_sizes" text;--> statement-breakpoint
ALTER TABLE "warehouse_receipts" ADD COLUMN "waybill_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "warehouse_receipts" ADD COLUMN "waybill_by" uuid;--> statement-breakpoint
ALTER TABLE "warehouse_receipts" ADD COLUMN "waybill_sent_at" timestamp with time zone;
