CREATE TABLE "notification_templates" (
	"event" text NOT NULL,
	"locale" text NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_templates_event_locale_pk" PRIMARY KEY("event","locale")
);
--> statement-breakpoint
CREATE TABLE "shipment_stage_labels" (
	"key" text PRIMARY KEY NOT NULL,
	"label_ar" text DEFAULT '' NOT NULL,
	"label_en" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipment_statuses" (
	"id" serial PRIMARY KEY NOT NULL,
	"stage" text NOT NULL,
	"label_ar" text NOT NULL,
	"label_en" text NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "approval_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"order_id" uuid NOT NULL,
	"requested_by" uuid NOT NULL,
	"reason" text NOT NULL,
	"days" integer,
	"status" text DEFAULT 'pending' NOT NULL,
	"decision_note" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "staff_ai_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"month" text NOT NULL,
	"locale" text NOT NULL,
	"result" jsonb NOT NULL,
	"model" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid
);
--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "base_total" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "shipment_events" ADD COLUMN "status_id" integer;--> statement-breakpoint
ALTER TABLE "approval_requests" ADD CONSTRAINT "approval_requests_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_ai_reviews" ADD CONSTRAINT "staff_ai_reviews_staff_id_staff_users_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_ai_reviews" ADD CONSTRAINT "staff_ai_reviews_created_by_staff_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."staff_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "approval_requests_status_idx" ON "approval_requests" USING btree ("status","kind");--> statement-breakpoint
CREATE INDEX "approval_requests_order_idx" ON "approval_requests" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "staff_ai_reviews_staff_month_uq" ON "staff_ai_reviews" USING btree ("staff_id","month");--> statement-breakpoint
ALTER TABLE "shipment_events" ADD CONSTRAINT "shipment_events_status_id_shipment_statuses_id_fk" FOREIGN KEY ("status_id") REFERENCES "public"."shipment_statuses"("id") ON DELETE no action ON UPDATE no action;