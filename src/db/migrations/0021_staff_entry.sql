-- Who created a shipment (staff "new shipment" flow and the order page). Orders already have created_by_staff_id.
ALTER TABLE "shipments" ADD COLUMN "created_by_staff_id" uuid;--> statement-breakpoint
-- Existing shipments: the employee recorded in the audit trail when the shipment was created.
UPDATE "shipments" s SET "created_by_staff_id" = a."actor_id" FROM "audit_log" a WHERE a."entity" = 'shipment' AND a."action" = 'shipment.create' AND a."entity_id" = s."id"::text AND a."actor_id" IS NOT NULL;
