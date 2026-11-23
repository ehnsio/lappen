import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { matcher } from "@/core/register";
import { norm } from "@/core/text";
import type { Deal, StoreInfo } from "@/core/types";
import type { Db } from "@/db";
import { deals, stores, unmatched } from "@/db/schema";
import type { Offer } from "@/scraper/axfood";

export interface ImportSummary {
  storeId: string;
  offers: number;
  matched: number;
  unmatchedTitles: string[];
}

/** Which register product an offer is for, if any. */
export const productKeyFor = (offer: Pick<Offer, "title">) => matcher.match(offer.title)?.key ?? null;

/** What makes two offers in one import the same offer. */
const identity = (o: Offer) =>
  o.key ?? [o.title, o.brand, o.volume, o.offer, o.validFrom, o.validTo].map((v) => v ?? "").join("|");

/**
 * Stores one store's offers from one import, in place of what the store had: there is no
 * history. Offers the register does not recognise are stored all the same.
 * `allowEmpty`: for a single small store an empty list is believable; for a whole chain
 * it is far more likely a broken source, and what is stored is kept.
 * With `write: false` nothing is saved.
 */
export async function importDeals(
  db: Db,
  storeId: string,
  offers: Offer[],
  { write = true, allowEmpty = false }: { write?: boolean; allowEmpty?: boolean } = {},
): Promise<ImportSummary> {
  if (offers.length === 0 && !allowEmpty) throw new Error(`${storeId}: no offers found, keeping what is stored`);

  // The same offer can appear twice in one response.
  const unique = [...new Map(offers.map((o) => [identity(o), o])).values()];
  const rows = unique.map((o) => {
    const { limit, key, ...rest } = o;
    void key;
    return { ...rest, storeId, purchaseLimit: limit, productKey: productKeyFor(o) };
  });
  const missing = rows.filter((r) => !r.productKey);

  if (write) {
    await db.transaction(async (tx) => {
      await tx.delete(deals).where(eq(deals.storeId, storeId));
      if (rows.length > 0) await tx.insert(deals).values(rows);
    });
  }

  return {
    storeId,
    offers: offers.length,
    matched: rows.length - missing.length,
    unmatchedTitles: [...new Set(missing.map((r) => r.title))].sort((a, b) => a.localeCompare(b, "sv")),
  };
}

/** Notes offer titles the register could not place, for review. Each title counts once per call. */
export async function tallyUnmatched(db: Db, titles: Iterable<string>): Promise<void> {
  const byKey = new Map<string, string>();
  for (const title of titles) {
    const key = norm(title);
    if (key && !byKey.has(key)) byKey.set(key, title);
  }
  for (const [key, title] of byKey) {
    await db
      .insert(unmatched)
      .values({ normText: key, source: "offer", sampleText: title.slice(0, 80) })
      .onConflictDoUpdate({
        target: [unmatched.normText, unmatched.source],
        set: { count: sql`${unmatched.count} + 1`, lastSeen: new Date() },
      });
  }
}

/** Today's date in Sweden, as the stores count it. */
export function stockholmDate(now = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm" }).format(now);
}

/** Monday 00:00 in Sweden this week: the stores change their offers on Mondays. */
const WEEK_START = sql`date_trunc('week', now() at time zone 'Europe/Stockholm') at time zone 'Europe/Stockholm'`;

/** Whether a chain followed as a whole has had its offers fetched since this week began. */
export async function fetchedThisWeek(db: Db, storeId: string): Promise<boolean> {
  const rows = await db
    .select({ id: deals.id })
    .from(deals)
    .where(and(eq(deals.storeId, storeId), gte(deals.scrapedAt, WEEK_START)))
    .limit(1);
  return rows.length > 0;
}

/** The page paths of a chain's stores whose offers have been fetched since this week began. */
export async function pathsFetchedThisWeek(db: Db, chain: string): Promise<Set<string>> {
  const rows = await db
    .select({ path: stores.path })
    .from(stores)
    .where(and(eq(stores.chain, chain), gte(stores.offersAt, WEEK_START)));
  return new Set(rows.map((r) => r.path));
}

/** The offers in the given stores that are valid on the given day. */
export async function currentDeals(db: Db, storeIds: readonly string[], today = stockholmDate()): Promise<Deal[]> {
  if (storeIds.length === 0) return [];
  return db
    .select({
      storeId: deals.storeId,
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
    .where(and(inArray(deals.storeId, [...storeIds]), lte(deals.validFrom, today), gte(deals.validTo, today)))
    .orderBy(deals.storeId, deals.title);
}

export interface StoreRow {
  id: string;
  chain: string;
  name: string;
  address: string | null;
  zip: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  path: string;
}

/** Adds a store, or brings what is known about it up to date, and notes that its offers were just fetched. */
export async function saveStore(db: Db, store: StoreRow): Promise<void> {
  const { id, ...rest } = store;
  const fresh = { ...rest, offersAt: new Date() };
  await db.insert(stores).values({ id, ...fresh }).onConflictDoUpdate({ target: stores.id, set: fresh });
}

/** "Södermalm" and "sodermalm" are the same search. */
const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const EARTH_KM = 6371;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Kilometres between two points, as the crow flies. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(h));
}

/**
 * Stores for the picker: the nearest to a place, or those whose name, street or town has
 * every word of a search. There are few enough stores to look through them all.
 */
export async function findStores(
  db: Db,
  by: { near: { lat: number; lng: number } } | { query: string },
  limit = 20,
): Promise<StoreInfo[]> {
  const all = await db.select().from(stores);
  const info = (s: (typeof all)[number], distance?: number): StoreInfo => ({
    id: s.id,
    chain: s.chain,
    name: s.name,
    address: s.address,
    city: s.city,
    ...(distance === undefined ? {} : { distanceKm: Math.round(distance * 10) / 10 }),
  });

  if ("near" in by) {
    return all
      .flatMap((s) => (s.lat === null || s.lng === null ? [] : [{ s, d: distanceKm(by.near, { lat: s.lat, lng: s.lng }) }]))
      .sort((a, b) => a.d - b.d)
      .slice(0, limit)
      .map(({ s, d }) => info(s, d));
  }
  const words = fold(by.query).split(" ").filter(Boolean);
  if (words.length === 0) return [];
  return all
    .filter((s) => {
      const text = fold(`${s.name} ${s.address ?? ""} ${s.city ?? ""} ${s.zip ?? ""}`);
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => a.name.localeCompare(b.name, "sv"))
    .slice(0, limit)
    .map((s) => info(s));
}
