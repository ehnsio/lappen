import { bigint, boolean, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { ListState } from "@/core/ops";

const tz = (name: string) => timestamp(name, { withTimezone: true });

/**
 * One row per list. The whole list is one small JSON document: every change
 * arrives as ops that are applied to it in order, under a row lock.
 */
export const lists = pgTable("lists", {
  /** The secret in the URL: /l/<slug>. */
  slug: text("slug").primaryKey(),
  state: jsonb("state").$type<ListState>().notNull(),
  /** Bumped on every change. Devices ask "anything newer than version N?". */
  version: bigint("version", { mode: "number" }).notNull().default(0),
  /** Ids of the latest batches applied, so a retried request is not applied twice. */
  recentBatches: jsonb("recent_batches").$type<string[]>().notNull().default([]),
  /** Set when someone deletes the list for everyone. The row stays as a tombstone. */
  deletedAt: tz("deleted_at"),
  createdAt: tz("created_at").notNull().defaultNow(),
  updatedAt: tz("updated_at").notNull().defaultNow(),
});

/**
 * Every offer ever imported. Rows are never deleted: an offer that is still
 * running the next week is the same row with a newer `lastSeenAt`. The app
 * only reads the current ones; the history is kept for our own use.
 */
export const deals = pgTable(
  "deals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Chain, title, brand, volume, offer and dates joined: what makes an offer the same offer. */
    fingerprint: text("fingerprint").notNull().unique(),
    chain: text("chain").notNull(),
    /** Register key, or null when the offer title could not be matched. */
    productKey: text("product_key"),
    title: text("title").notNull(),
    brand: text("brand"),
    /** Pack size as the store writes it, e.g. "500g". */
    volume: text("volume"),
    /** The offer as shown to people, e.g. "2 för 89 kr". */
    offer: text("offer").notNull(),
    /** Only for members of the chain's loyalty programme. */
    memberOnly: boolean("member_only").notNull().default(false),
    /** Product picture on the store's image server; not copied. */
    image: text("image"),
    description: text("description"),
    comparePrice: text("compare_price"),
    regularPrice: text("regular_price"),
    save: text("save"),
    /** Purchase limit as the store writes it, e.g. "Max 3 köp". */
    purchaseLimit: text("purchase_limit"),
    validFrom: date("valid_from").notNull(),
    validTo: date("valid_to").notNull(),
    /** When the offer first appeared in an import. */
    scrapedAt: tz("scraped_at").notNull().defaultNow(),
    /** The latest import that still listed it. Offers missing from a chain's latest import are over. */
    lastSeenAt: tz("last_seen_at").notNull().defaultNow(),
  },
  (t) => [index("deals_chain_seen").on(t.chain, t.lastSeenAt)],
);

/**
 * Texts the register could not place, across all lists, for batch review.
 * No list is recorded: this is only a tally of words.
 */
export const unmatched = pgTable(
  "unmatched",
  {
    normText: text("norm_text").notNull(),
    /** "item" for something a user wrote, "offer" for a scraped deal title. */
    source: text("source").notNull(),
    sampleText: text("sample_text").notNull(),
    count: integer("count").notNull().default(1),
    /** How often each department was picked by users: { mejeri: 3, … }. */
    pickedCats: jsonb("picked_cats").$type<Record<string, number>>().notNull().default({}),
    firstSeen: tz("first_seen").notNull().defaultNow(),
    lastSeen: tz("last_seen").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.normText, t.source] })],
);
