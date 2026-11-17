import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

const tz = (name: string) => timestamp(name, { withTimezone: true });

export const lists = pgTable("lists", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** The secret in the URL: /l/<slug>. */
  slug: text("slug").notNull().unique(),
  name: text("name").notNull().default("Hemma"),
  /** Department ids in walking order; null means the default order. */
  catOrder: jsonb("cat_order").$type<string[]>(),
  /** Chains whose deals this list shows. */
  chains: jsonb("chains").$type<string[]>().notNull().default([]),
  /** Bumped on every change; rows carry the version they last changed at. */
  version: bigint("version", { mode: "number" }).notNull().default(0),
  /** Last Stockholm date the bought items were cleared. */
  clearedOn: date("cleared_on"),
  createdAt: tz("created_at").notNull().defaultNow(),
});

export const items = pgTable(
  "items",
  {
    id: uuid("id").primaryKey(),
    listId: uuid("list_id")
      .notNull()
      .references(() => lists.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    prio: smallint("prio").notNull().default(2),
    cat: text("cat"),
    pinned: boolean("pinned").notNull().default(false),
    tagIds: uuid("tag_ids").array().notNull().default([]),
    boughtAt: tz("bought_at"),
    boughtBy: text("bought_by"),
    rev: bigint("rev", { mode: "number" }).notNull(),
    deletedAt: tz("deleted_at"),
  },
  (t) => [index("items_list_rev").on(t.listId, t.rev)],
);

export const tags = pgTable(
  "tags",
  {
    id: uuid("id").primaryKey(),
    listId: uuid("list_id")
      .notNull()
      .references(() => lists.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    whenText: text("when_text").notNull().default(""),
    style: smallint("style").notNull().default(0),
    rev: bigint("rev", { mode: "number" }).notNull(),
    deletedAt: tz("deleted_at"),
  },
  (t) => [index("tags_list_rev").on(t.listId, t.rev)],
);

/** Departments a list has chosen for a free text, so it is only asked once. */
export const learned = pgTable(
  "learned",
  {
    listId: uuid("list_id")
      .notNull()
      .references(() => lists.id, { onDelete: "cascade" }),
    normText: text("norm_text").notNull(),
    cat: text("cat").notNull(),
    rev: bigint("rev", { mode: "number" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.listId, t.normText] })],
);

/** Purchase history per list, behind "Brukar köpa". */
export const purchases = pgTable(
  "purchases",
  {
    listId: uuid("list_id")
      .notNull()
      .references(() => lists.id, { onDelete: "cascade" }),
    normText: text("norm_text").notNull(),
    displayText: text("display_text").notNull(),
    count: integer("count").notNull().default(1),
    lastBoughtAt: tz("last_bought_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.listId, t.normText] })],
);

export const deals = pgTable(
  "deals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    chain: text("chain").notNull(),
    /** Register key, or null when the offer title could not be matched. */
    productKey: text("product_key"),
    title: text("title").notNull(),
    offer: text("offer").notNull(),
    validFrom: date("valid_from").notNull(),
    validTo: date("valid_to").notNull(),
    scrapedAt: tz("scraped_at").notNull().defaultNow(),
  },
  (t) => [index("deals_chain_valid").on(t.chain, t.validTo)],
);

/**
 * Texts the register could not place, across all lists, for batch review.
 * No list id is stored: this is only a tally of words.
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
