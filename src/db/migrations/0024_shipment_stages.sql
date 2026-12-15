ALTER TABLE "shipments" ALTER COLUMN "stage" SET DEFAULT 'awaiting';--> statement-breakpoint
UPDATE "shipments" SET "stage" = CASE "stage" WHEN 'picked_up' THEN 'awaiting' ELSE 'in_transit' END WHERE "stage" IN ('picked_up', 'customs', 'ready');--> statement-breakpoint
UPDATE "containers" SET "status" = CASE "status" WHEN 'picked_up' THEN 'awaiting' ELSE 'in_transit' END WHERE "status" IN ('picked_up', 'customs', 'ready');--> statement-breakpoint
UPDATE "shipment_statuses" SET "stage" = CASE "stage" WHEN 'picked_up' THEN 'awaiting' ELSE 'in_transit' END WHERE "stage" IN ('picked_up', 'customs', 'ready');--> statement-breakpoint
DELETE FROM "shipment_stage_labels" WHERE "key" IN ('picked_up', 'warehouse', 'in_transit', 'customs', 'ready');
