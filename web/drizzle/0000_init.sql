CREATE TYPE "public"."connection_status" AS ENUM('online', 'connecting', 'idle', 'offline', 'auth_failed');--> statement-breakpoint
CREATE TYPE "public"."direction" AS ENUM('long', 'short');--> statement-breakpoint
CREATE TYPE "public"."execution_code_kind" AS ENUM('skip', 'error');--> statement-breakpoint
CREATE TYPE "public"."execution_status" AS ENUM('queued', 'placing', 'placed', 'filled', 'skipped', 'failed', 'delayed', 'unconfirmed');--> statement-breakpoint
CREATE TYPE "public"."loss_limit_unit" AS ENUM('percent', 'amount');--> statement-breakpoint
CREATE TYPE "public"."order_type" AS ENUM('market', 'buy_limit', 'buy_stop', 'sell_limit', 'sell_stop');--> statement-breakpoint
CREATE TYPE "public"."plan_id" AS ENUM('free', 'pro', 'premium');--> statement-breakpoint
CREATE TYPE "public"."platform" AS ENUM('mt4', 'mt5');--> statement-breakpoint
CREATE TYPE "public"."signal_status" AS ENUM('draft', 'executing', 'completed');--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"action" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" text,
	"before" jsonb,
	"after" jsonb,
	"ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "executions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"signal_id" uuid NOT NULL,
	"account_id" uuid,
	"account_label" text NOT NULL,
	"currency" text NOT NULL,
	"order_type" "order_type" NOT NULL,
	"lot_size" numeric(12, 2) DEFAULT 0 NOT NULL,
	"risk_amount" numeric(18, 2) DEFAULT 0 NOT NULL,
	"status" "execution_status" DEFAULT 'queued' NOT NULL,
	"code_kind" "execution_code_kind",
	"code" text,
	"message" text,
	"broker_order_id" text,
	"fill_price" numeric(20, 10),
	"client_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "executions_clientId_unique" UNIQUE("client_id")
);
--> statement-breakpoint
CREATE TABLE "signal_accounts" (
	"signal_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	CONSTRAINT "signal_accounts_signal_id_account_id_pk" PRIMARY KEY("signal_id","account_id")
);
--> statement-breakpoint
CREATE TABLE "signals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"direction" "direction" NOT NULL,
	"symbol" text NOT NULL,
	"entry" numeric(20, 10) NOT NULL,
	"stop_loss" numeric(20, 10) NOT NULL,
	"take_profit" numeric(20, 10) NOT NULL,
	"timeframe" text,
	"price_digits" integer NOT NULL,
	"image_key" text,
	"raw_parse" jsonb,
	"was_edited" boolean DEFAULT false NOT NULL,
	"idempotency_key" text NOT NULL,
	"status" "signal_status" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "signals_idempotencyKey_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "trading_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"metaapi_account_id" text,
	"label" text NOT NULL,
	"broker" text NOT NULL,
	"server" text NOT NULL,
	"platform" "platform" NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"currency" text,
	"risk_pct" numeric(5, 2) DEFAULT 1 NOT NULL,
	"max_daily_loss_unit" "loss_limit_unit" DEFAULT 'percent' NOT NULL,
	"max_daily_loss_value" numeric(18, 2) DEFAULT 3 NOT NULL,
	"max_open_trades" integer DEFAULT 5 NOT NULL,
	"allowed_symbols" text[] DEFAULT '{}'::text[] NOT NULL,
	"min_risk_reward" numeric(6, 2) DEFAULT 1 NOT NULL,
	"max_lot" numeric(12, 2),
	"drift_tolerance" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"symbol_map" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"status" "connection_status" DEFAULT 'connecting' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trading_accounts_metaapiAccountId_unique" UNIQUE("metaapi_account_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"plan" "plan_id" DEFAULT 'free' NOT NULL,
	"execution_paused" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "executions" ADD CONSTRAINT "executions_signal_id_signals_id_fk" FOREIGN KEY ("signal_id") REFERENCES "public"."signals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "executions" ADD CONSTRAINT "executions_account_id_trading_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."trading_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signal_accounts" ADD CONSTRAINT "signal_accounts_signal_id_signals_id_fk" FOREIGN KEY ("signal_id") REFERENCES "public"."signals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signal_accounts" ADD CONSTRAINT "signal_accounts_account_id_trading_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."trading_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signals" ADD CONSTRAINT "signals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trading_accounts" ADD CONSTRAINT "trading_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_log_user_id_created_at_index" ON "audit_log" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "executions_signal_id_index" ON "executions" USING btree ("signal_id");--> statement-breakpoint
CREATE INDEX "signals_user_id_created_at_index" ON "signals" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "trading_accounts_user_id_index" ON "trading_accounts" USING btree ("user_id");