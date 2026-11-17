CREATE TABLE "deals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fingerprint" text NOT NULL,
	"chain" text NOT NULL,
	"product_key" text,
	"title" text NOT NULL,
	"brand" text,
	"volume" text,
	"offer" text NOT NULL,
	"member_only" boolean DEFAULT false NOT NULL,
	"image" text,
	"description" text,
	"compare_price" text,
	"regular_price" text,
	"save" text,
	"purchase_limit" text,
	"valid_from" date NOT NULL,
	"valid_to" date NOT NULL,
	"scraped_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deals_fingerprint_unique" UNIQUE("fingerprint")
);
--> statement-breakpoint
CREATE TABLE "lists" (
	"slug" text PRIMARY KEY NOT NULL,
	"state" jsonb NOT NULL,
	"version" bigint DEFAULT 0 NOT NULL,
	"recent_batches" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "unmatched" (
	"norm_text" text NOT NULL,
	"source" text NOT NULL,
	"sample_text" text NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"picked_cats" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"first_seen" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "unmatched_norm_text_source_pk" PRIMARY KEY("norm_text","source")
);
--> statement-breakpoint
CREATE INDEX "deals_chain_seen" ON "deals" USING btree ("chain","last_seen_at");