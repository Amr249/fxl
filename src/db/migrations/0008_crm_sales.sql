CREATE TABLE "crm_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"customer_id" uuid NOT NULL,
	"staff_id" uuid,
	"kind" text NOT NULL,
	"value" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "crm_stages" (
	"key" text PRIMARY KEY NOT NULL,
	"label_ar" text NOT NULL,
	"label_en" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "customers" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "created_by_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "assigned_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "handoff_dept" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "handoff_note" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "handoff_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "handoff_by" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "cost_total" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "list_total" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "discount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "approval" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "approval_note" text;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "approved_by" uuid;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "staff_users" ADD COLUMN "team_lead" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "staff_users" ADD COLUMN "commission_rate" numeric(5, 2) DEFAULT '10' NOT NULL;--> statement-breakpoint
ALTER TABLE "crm_events" ADD CONSTRAINT "crm_events_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "crm_events_staff_idx" ON "crm_events" USING btree ("staff_id","created_at");--> statement-breakpoint
CREATE INDEX "crm_events_customer_idx" ON "crm_events" USING btree ("customer_id");