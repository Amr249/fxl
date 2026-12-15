CREATE TABLE "fin_profit_reviews" (
	"order_id" uuid PRIMARY KEY NOT NULL,
	"reviewed_by" uuid NOT NULL,
	"reviewed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"note" text,
	"net_usd" numeric(16, 2) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fin_profit_reviews" ADD CONSTRAINT "fin_profit_reviews_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fin_entries_pending" ON "fin_entries" USING btree ("kind") WHERE "fin_entries"."status" = 'pending';