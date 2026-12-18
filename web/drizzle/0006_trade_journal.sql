CREATE TYPE "public"."close_reason" AS ENUM('take_profit', 'stop_loss', 'trader', 'stop_out', 'other');--> statement-breakpoint
CREATE TYPE "public"."trade_state" AS ENUM('pending', 'open', 'closed', 'unfilled');--> statement-breakpoint
CREATE TABLE "trades" (
	"execution_id" uuid PRIMARY KEY NOT NULL,
	"position_id" text,
	"state" "trade_state" DEFAULT 'pending' NOT NULL,
	"is_demo" boolean NOT NULL,
	"opened_at" timestamp with time zone,
	"open_price" numeric(20, 10),
	"volume" numeric(12, 2),
	"closed_at" timestamp with time zone,
	"close_price" numeric(20, 10),
	"close_reason" "close_reason",
	"profit" numeric(18, 2),
	"commission" numeric(18, 2),
	"swap" numeric(18, 2),
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "executions" ADD COLUMN "balance_at_send" numeric(18, 2);--> statement-breakpoint
ALTER TABLE "signals" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "signals" ADD COLUMN "note_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_execution_id_executions_id_fk" FOREIGN KEY ("execution_id") REFERENCES "public"."executions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trades_state_index" ON "trades" USING btree ("state");