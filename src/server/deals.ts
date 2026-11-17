import { and, eq, gte, lte, sql } from "drizzle-orm";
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

/**
 * Replaces a chain's deals with this week's offers. Offers the register does
 * not recognise are still stored (they show in the deals list) and tallied
 * for review. With `write: false` nothing is saved.
 */
export async function importDeals(db: Db, chain: Chain, offers: Offer[], write = true): Promise<ImportSummary> {
  // An empty result is far more likely a broken source than a week without offers.
  if (offers.length === 0) throw new Error(`${chain}: no offers found, keeping what is stored`);

  const rows = offers.map(({ limit, ...o }) => ({ ...o, purchaseLimit: limit, productKey: productKeyFor(o) }));
  const missing = rows.filter((r) => !r.productKey);

  if (write) {
    await db.transaction(async (tx) => {
      await tx.delete(deals).where(eq(deals.chain, chain));
      await tx.insert(deals).values(rows);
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
    offers: rows.length,
    matched: rows.length - missing.length,
    unmatchedTitles: [...new Set(missing.map((r) => r.title))].sort((a, b) => a.localeCompare(b, "sv")),
  };
}

/** Today's date in Sweden, as the stores count it. */
export function stockholmDate(now = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm" }).format(now);
}

/** The deals that are valid on the given day. */
export async function currentDeals(db: Db, today = stockholmDate()): Promise<Deal[]> {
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
    .where(and(lte(deals.validFrom, today), gte(deals.validTo, today)))
    .orderBy(deals.chain, deals.title);
}
