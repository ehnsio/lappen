CREATE TABLE "stores" (
	"id" text PRIMARY KEY NOT NULL,
	"chain" text NOT NULL,
	"name" text NOT NULL,
	"address" text,
	"zip" text,
	"city" text,
	"lat" double precision,
	"lng" double precision,
	"path" text NOT NULL,
	"offers_at" timestamp with time zone
);
--> statement-breakpoint
-- History goes: only what each chain's latest import listed is kept, and those offers
-- move to the store that stands for the whole chain.
DELETE FROM "deals" d USING (SELECT "chain", max("last_seen_at") AS seen FROM "deals" GROUP BY "chain") latest
	WHERE d."chain" = latest."chain" AND d."last_seen_at" < latest.seen;--> statement-breakpoint
DELETE FROM "deals" WHERE "chain" NOT IN ('Willys', 'Hemköp');--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT "deals_fingerprint_unique";--> statement-breakpoint
DROP INDEX "deals_chain_seen";--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "store_id" text;--> statement-breakpoint
UPDATE "deals" SET "store_id" = CASE "chain" WHEN 'Willys' THEN 'willys' ELSE 'hemkop' END;--> statement-breakpoint
ALTER TABLE "deals" ALTER COLUMN "store_id" SET NOT NULL;--> statement-breakpoint
CREATE INDEX "deals_store" ON "deals" USING btree ("store_id");--> statement-breakpoint
ALTER TABLE "deals" DROP COLUMN "fingerprint";--> statement-breakpoint
ALTER TABLE "deals" DROP COLUMN "last_seen_at";