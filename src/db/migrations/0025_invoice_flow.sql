ALTER TABLE "invoices" ADD COLUMN "created_by" uuid;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "sent_by" uuid;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "due_days" integer;
