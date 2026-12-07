import { and, eq, gt, gte, inArray, lt, lte, or, sql, type SQL } from "drizzle-orm";
import { matcher } from "@/core/register";
import { norm } from "@/core/text";
import type { Deal, StoreInfo } from "@/core/types";
import { addDays, importPart, nextWeek, stockholmDate } from "@/core/weeks";
import type { Db } from "@/db";
import { deals, stores, unmatched } from "@/db/schema";
import type { Offer } from "@/scraper/axfood";

export { stockholmDate };

export interface ImportSummary {
  storeId: string;
  offers: number;
  /** Of them, how many start next week: published early. */
  nextWeek: number;
  matched: number;
  unmatchedTitles: string[];
}

/** Which register product an offer is for, if any. */
export const productKeyFor = (offer: Pick<Offer, "title">) => matcher.match(offer.title)?.key ?? null;

/** What makes two offers in one import the same offer. */
const identity = (o: Offer) =>
  o.key ?? [o.title, o.brand, o.volume, o.offer, o.validFrom, o.validTo].map((v) => v ?? "").join("|");

/**
 * Stores one store's offers from one import, in place of what the store had for the same
 * weeks (see `importPart`): offers already running are replaced by the running ones fetched,
 * next week's by next week's. A part the import does not bring is kept, so a Sunday fetch
 * that has only next week's offers leaves Sunday's own. Offers that have ended go. There is
 * no history. Offers the register does not recognise are stored all the same.
 * `allowEmpty`: for a single small store an empty list is believable, and what it had runs
 * out by its own dates; for a whole chain it is far more likely a broken source, and the
 * import is refused. With `write: false` nothing is saved.
 */
export async function importDeals(
  db: Db,
  storeId: string,
  offers: Offer[],
  {
    write = true,
    allowEmpty = false,
    today = stockholmDate(),
  }: { write?: boolean; allowEmpty?: boolean; today?: string } = {},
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
    const replaced: SQL[] = [lt(deals.validTo, today)];
    for (const part of new Set(rows.map((r) => importPart(r.validFrom, today)))) {
      replaced.push(
        part === "now"
          ? lte(deals.validFrom, today)
          : and(gt(deals.validFrom, today), gte(deals.validFrom, part), lte(deals.validFrom, addDays(part, 6)))!,
      );
    }
    await db.transaction(async (tx) => {
      await tx.delete(deals).where(and(eq(deals.storeId, storeId), or(...replaced)));
      if (rows.length > 0) await tx.insert(deals).values(rows);
    });
  }

  const next = nextWeek(today);
  return {
    storeId,
    offers: offers.length,
    nextWeek: unique.filter((o) => o.validFrom >= next.from && o.validFrom <= next.to).length,
    matched: rows.length - missing.length,
    unmatchedTitles: [...new Set(missing.map((r) => r.title))].sort((a, b) => a.localeCompare(b, "sv")),
  };
}

/** Takes away every offer a store has: for a store that is no longer read at all. */
export async function clearDeals(db: Db, storeId: string): Promise<void> {
  await db.delete(deals).where(eq(deals.storeId, storeId));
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

/**
 * When a chain's offers for next week were first stored, or null while none is: the day
 * the chain published them is the day its stores had to be read again.
 */
export async function nextWeekFoundAt(db: Db, chain: string, today = stockholmDate()): Promise<Date | null> {
  const next = nextWeek(today);
  const [row] = await db
    .select({ at: sql<Date | string | null>`min(${deals.scrapedAt})` })
    .from(deals)
    .where(and(eq(deals.chain, chain), gte(deals.validFrom, next.from), lte(deals.validFrom, next.to)));
  return row?.at ? new Date(row.at) : null;
}

/** The page paths of a chain's stores whose offers have been fetched since `since`. */
export async function pathsFetchedSince(db: Db, chain: string, since: Date): Promise<Set<string>> {
  const rows = await db
    .select({ path: stores.path })
    .from(stores)
    .where(and(eq(stores.chain, chain), gte(stores.offersAt, since)));
  return new Set(rows.map((r) => r.path));
}

/** How many of a chain's stores are looked at for next week's offers before reading them all. */
const PROBE_STORES = 3;
/**
 * For --next-week: which of a chain's stores to read, or null when next week's offers are
 * not out yet. Until next week is found, a few stores read this week are read with `read`,
 * which answers how many of a store's offers start next week; when one has any, every
 * store not read since next week was found is to be read.
 */
export async function storesForNextWeek<S extends { path: string }>(
  db: Db | null,
  chain: string,
  stores: S[],
  read: (store: S) => Promise<number>,
  { log = console.log, today = stockholmDate() }: { log?: (line: string) => void; today?: string } = {},
): Promise<S[] | null> {
  let since = db ? await nextWeekFoundAt(db, chain, today) : null;
  if (!since) {
    const fresh = db ? await pathsFetchedThisWeek(db, chain) : new Set<string>();
    const probes = [...stores.filter((s) => fresh.has(s.path)), ...stores.filter((s) => !fresh.has(s.path))].slice(0, PROBE_STORES);
    let found = false;
    for (const store of probes) {
      if ((await read(store)) > 0) {
        found = true;
        break;
      }
    }
    if (!found) {
      log(`${chain}: next week's offers are not out yet (${probes.length} stores looked at)`);
      return null;
    }
    log(`${chain}: next week's offers are out, reading every store`);
    // In a dry run nothing was stored, so there is no day to count from: every store is read.
    since = db ? await nextWeekFoundAt(db, chain, today) : null;
  }
  const done = db && since ? await pathsFetchedSince(db, chain, since) : new Set<string>();
  if (done.size > 0) log(`${chain}: ${done.size} stores already read since next week's offers came out, left out`);
  return stores.filter((s) => !done.has(s.path));
}

/**
 * The offers in the given stores that run on the given day, and those that start next week
 * (see `weekOf`). Offers starting later this week wait for their day.
 */
export async function currentDeals(db: Db, storeIds: readonly string[], today = stockholmDate()): Promise<Deal[]> {
  if (storeIds.length === 0) return [];
  const next = nextWeek(today);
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
    .where(
      and(
        inArray(deals.storeId, [...storeIds]),
        gte(deals.validTo, today),
        or(lte(deals.validFrom, today), and(gte(deals.validFrom, next.from), lte(deals.validFrom, next.to))),
      ),
    )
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
