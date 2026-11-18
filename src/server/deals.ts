import { and, eq, gte, lte, max, sql } from "drizzle-orm";
import { matcher } from "@/core/register";
import { norm } from "@/core/text";
import type { Chain, Deal } from "@/core/types";
import type { Db } from "@/db";
import { deals, unmatched } from "@/db/schema";
import type { Offer } from "@/scraper/axfood";

export interface ImportSummary {
  chain: Chain;
  offers: number;
  matched: number;
  unmatchedTitles: string[];
}

/** Which register product an offer is for, if any. */
export const productKeyFor = (offer: Pick<Offer, "title">) => matcher.match(offer.title)?.key ?? null;

/** What makes two imported offers the same offer. */
const fingerprint = (o: Offer) =>
  o.key
    ? `${o.chain}|#${o.key}`
    : [o.chain, o.title, o.brand, o.volume, o.offer, o.validFrom, o.validTo].map((v) => v ?? "").join("|");

/**
 * Stores a chain's offers from one import. Nothing is deleted: offers seen
 * before are marked as still running, new ones are added, and the ones this
 * import no longer lists simply stop being current. Offers the register does
 * not recognise are still stored and are tallied for review.
 * With `write: false` nothing is saved.
 */
export async function importDeals(db: Db, chain: Chain, offers: Offer[], write = true): Promise<ImportSummary> {
  // An empty result is far more likely a broken source than a week without offers.
  if (offers.length === 0) throw new Error(`${chain}: no offers found, keeping what is stored`);

  const seenAt = new Date();
  // The same offer can appear twice in one response; the database takes each once.
  const unique = [...new Map(offers.map((o) => [fingerprint(o), o])).values()];
  const rows = unique.map((o) => {
    const { limit, key, ...rest } = o;
    void key;
    return { ...rest, purchaseLimit: limit, productKey: productKeyFor(o), fingerprint: fingerprint(o), lastSeenAt: seenAt };
  });
  const missing = rows.filter((r) => !r.productKey);

  if (write) {
    await db
      .insert(deals)
      .values(rows)
      .onConflictDoUpdate({
        target: deals.fingerprint,
        set: {
          lastSeenAt: seenAt,
          // Details the store may have corrected since last time.
          title: sql`excluded.title`,
          brand: sql`excluded.brand`,
          volume: sql`excluded.volume`,
          offer: sql`excluded.offer`,
          validTo: sql`excluded.valid_to`,
          productKey: sql`excluded.product_key`,
          image: sql`excluded.image`,
          description: sql`excluded.description`,
          comparePrice: sql`excluded.compare_price`,
          regularPrice: sql`excluded.regular_price`,
          save: sql`excluded.save`,
          purchaseLimit: sql`excluded.purchase_limit`,
          memberOnly: sql`excluded.member_only`,
        },
      });
    for (const title of new Set(missing.map((r) => r.title))) {
      const key = norm(title);
      if (!key) continue;
      await db
        .insert(unmatched)
        .values({ normText: key, source: "offer", sampleText: title.slice(0, 80) })
        .onConflictDoUpdate({
          target: [unmatched.normText, unmatched.source],
          set: { count: sql`${unmatched.count} + 1`, lastSeen: new Date() },
        });
    }
  }

  return {
    chain,
    offers: offers.length,
    matched: rows.length - missing.length,
    unmatchedTitles: [...new Set(missing.map((r) => r.title))].sort((a, b) => a.localeCompare(b, "sv")),
  };
}

/** Today's date in Sweden, as the stores count it. */
export function stockholmDate(now = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm" }).format(now);
}

/**
 * The deals to show on the given day: valid that day, and still listed in
 * their chain's latest import. Older offers stay in the table as history.
 */
export async function currentDeals(db: Db, today = stockholmDate()): Promise<Deal[]> {
  const latest = db
    .select({ chain: deals.chain, seenAt: max(deals.lastSeenAt).as("seen_at") })
    .from(deals)
    .groupBy(deals.chain)
    .as("latest");
  return db
    .select({
      chain: deals.chain,
      productKey: deals.productKey,
      title: deals.title,
      brand: deals.brand,
      volume: deals.volume,
      offer: deals.offer,
      memberOnly: deals.memberOnly,
      validTo: deals.validTo,
      validFrom: deals.validFrom,
      image: deals.image,
      description: deals.description,
      comparePrice: deals.comparePrice,
      regularPrice: deals.regularPrice,
      save: deals.save,
      limit: deals.purchaseLimit,
    })
    .from(deals)
    .innerJoin(latest, and(eq(deals.chain, latest.chain), eq(deals.lastSeenAt, latest.seenAt)))
    .where(and(lte(deals.validFrom, today), gte(deals.validTo, today)))
    .orderBy(deals.chain, deals.title);
}
