CREATE TABLE "deals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chain" text NOT NULL,
	"product_key" text,
	"title" text NOT NULL,
	"offer" text NOT NULL,
	"valid_from" date NOT NULL,
	"valid_to" date NOT NULL,
	"scraped_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"list_id" uuid NOT NULL,
	"text" text NOT NULL,
	"prio" smallint DEFAULT 2 NOT NULL,
	"cat" text,
	"pinned" boolean DEFAULT false NOT NULL,
	"tag_ids" uuid[] DEFAULT '{}' NOT NULL,
	"bought_at" timestamp with time zone,
	"bought_by" text,
	"rev" bigint NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "learned" (
	"list_id" uuid NOT NULL,
	"norm_text" text NOT NULL,
	"cat" text NOT NULL,
	"rev" bigint NOT NULL,
	CONSTRAINT "learned_list_id_norm_text_pk" PRIMARY KEY("list_id","norm_text")
);
--> statement-breakpoint
CREATE TABLE "lists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text DEFAULT 'Hemma' NOT NULL,
	"cat_order" jsonb,
	"chains" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"version" bigint DEFAULT 0 NOT NULL,
	"cleared_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lists_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "purchases" (
	"list_id" uuid NOT NULL,
	"norm_text" text NOT NULL,
	"display_text" text NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"last_bought_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "purchases_list_id_norm_text_pk" PRIMARY KEY("list_id","norm_text")
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" uuid PRIMARY KEY NOT NULL,
	"list_id" uuid NOT NULL,
	"name" text NOT NULL,
	"when_text" text DEFAULT '' NOT NULL,
	"style" smallint DEFAULT 0 NOT NULL,
	"rev" bigint NOT NULL,
	"deleted_at" timestamp with time zone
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
ALTER TABLE "items" ADD CONSTRAINT "items_list_id_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learned" ADD CONSTRAINT "learned_list_id_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_list_id_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_list_id_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deals_chain_valid" ON "deals" USING btree ("chain","valid_to");--> statement-breakpoint
CREATE INDEX "items_list_rev" ON "items" USING btree ("list_id","rev");--> statement-breakpoint
CREATE INDEX "tags_list_rev" ON "tags" USING btree ("list_id","rev");