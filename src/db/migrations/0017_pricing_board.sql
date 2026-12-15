CREATE TABLE "price_trips" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dest_port" text NOT NULL,
	"load_port" text NOT NULL,
	"carrier" text NOT NULL,
	"depart_on" date NOT NULL,
	"arrive_on" date,
	"price_20" numeric(12, 2),
	"price_20_cur" text DEFAULT 'USD' NOT NULL,
	"price_40" numeric(12, 2),
	"price_40_cur" text DEFAULT 'USD' NOT NULL,
	"acd_fee" numeric(12, 2),
	"acd_cur" text DEFAULT 'CNY' NOT NULL,
	"trucking_fee" numeric(12, 2),
	"trucking_cur" text DEFAULT 'CNY' NOT NULL,
	"port_fee" numeric(12, 2),
	"port_cur" text DEFAULT 'CNY' NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid
);
--> statement-breakpoint
ALTER TABLE "price_trips" ADD CONSTRAINT "price_trips_updated_by_staff_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."staff_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "price_trips_hidden_depart_idx" ON "price_trips" USING btree ("hidden","depart_on");