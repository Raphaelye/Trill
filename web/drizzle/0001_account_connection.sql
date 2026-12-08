ALTER TABLE "trading_accounts" ALTER COLUMN "broker" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "trading_accounts" ADD COLUMN "login" text NOT NULL;--> statement-breakpoint
ALTER TABLE "trading_accounts" ADD COLUMN "region" text;--> statement-breakpoint
ALTER TABLE "trading_accounts" ADD COLUMN "balance" numeric(18, 2);--> statement-breakpoint
ALTER TABLE "trading_accounts" ADD COLUMN "equity" numeric(18, 2);--> statement-breakpoint
ALTER TABLE "trading_accounts" ADD COLUMN "free_margin" numeric(18, 2);--> statement-breakpoint
ALTER TABLE "trading_accounts" ADD COLUMN "figures_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "trading_accounts" ADD COLUMN "deployed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "trading_accounts" ADD COLUMN "connected_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "trading_accounts" ADD COLUMN "status_reason" text;