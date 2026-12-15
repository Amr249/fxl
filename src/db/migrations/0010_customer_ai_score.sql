ALTER TABLE "customers" ADD COLUMN "ai_score" integer;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "ai_reasons" jsonb;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "ai_next_step" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "ai_scored_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "ai_model" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "ai_locale" text;