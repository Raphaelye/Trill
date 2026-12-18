-- Written by hand where drizzle-kit would drop and recreate the type, which fails while a user is on "free":
-- renaming the value keeps every user's plan and the column's default.
ALTER TYPE "public"."plan_id" RENAME VALUE 'free' TO 'trial';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "trial_started_at" timestamp with time zone;--> statement-breakpoint
CREATE TABLE "account_fingerprints" (
	"fingerprint" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "account_fingerprints_user_id_index" ON "account_fingerprints" USING btree ("user_id");--> statement-breakpoint
-- Accounts connected before this table existed; the same hash as accountFingerprint in lib/app-data/trial.ts.
INSERT INTO "account_fingerprints" ("fingerprint", "user_id", "created_at")
SELECT encode(sha256(convert_to(lower(btrim("server")) || '|' || btrim("login"), 'UTF8')), 'hex'), "user_id", "created_at"
FROM "trading_accounts" WHERE "metaapi_account_id" IS NOT NULL
ON CONFLICT DO NOTHING;
