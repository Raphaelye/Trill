ALTER TABLE "trading_accounts" ADD COLUMN "broker_symbols" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "trading_accounts" ADD COLUMN "broker_symbols_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "trading_accounts" ADD COLUMN "keep_deployed_until" timestamp with time zone;