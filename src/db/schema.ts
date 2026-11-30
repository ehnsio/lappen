import { bigint, boolean, date, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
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
 * Stores that can be picked one by one, with what "nära mig" needs to find them.
 * Chains followed as a whole have no row here; they are listed in the code.
 */
export const stores = pgTable("stores", {
  /** "ica-1004599": the chain and the chain's own number for the store. */
  id: text("id").primaryKey(),
  chain: text("chain").notNull(),
  name: text("name").notNull(),
  address: text("address"),
  zip: text("zip"),
  city: text("city"),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  /** The last part of the address of the store's offers page. */
  path: text("path").notNull(),
  /** When the store's offers were last fetched. */
  offersAt: tz("offers_at"),
});

/**
 * This week's offers, per store. No history: each import replaces what its store had.
 */
export const deals = pgTable(
  "deals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** A row in `stores`, or a whole chain: "willys". */
    storeId: text("store_id").notNull(),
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
    scrapedAt: tz("scraped_at").notNull().defaultNow(),
  },
  (t) => [index("deals_store").on(t.storeId)],
);

/**
 * Texts the register could not place, or placed somewhere else than people did, across
 * all lists, for batch review. No list is recorded: this is only a tally of words.
 */
export const unmatched = pgTable(
  "unmatched",
  {
    normText: text("norm_text").notNull(),
    /**
     * "item" for something a user wrote that the register does not know, "move" for
     * something it does know that a user put in another department, "offer" for a scraped deal title.
     */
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
