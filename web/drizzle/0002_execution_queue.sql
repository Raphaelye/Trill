ALTER TABLE "executions" ADD COLUMN "broker_symbol" text;--> statement-breakpoint
ALTER TABLE "executions" ADD COLUMN "retryable" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "executions" ADD COLUMN "queued_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "executions" ADD COLUMN "run_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "executions" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "executions" ADD COLUMN "lease_id" text;--> statement-breakpoint
ALTER TABLE "executions" ADD COLUMN "locked_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "executions" ADD COLUMN "sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "executions" ADD COLUMN "finished_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "signals" ADD COLUMN "read_levels" jsonb;--> statement-breakpoint
CREATE INDEX "executions_status_run_at_index" ON "executions" USING btree ("status","run_at");