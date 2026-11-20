import { fuzzyIncludes } from "@/core/match";
import { PRICE_SEARCH, type ShelfProduct } from "@/core/types";
import { parseProducts, searchUrl } from "@/scraper/axfood";

/** How many products one store answers with: enough to find the one the household buys. */
export const MAX_HITS = 12;
const TIMEOUT_MS = 8_000;

export class PriceError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Keeps what the search was for. A store's search is generous: "kvarg" also finds skyr and
 * cottage cheese, so only products with every searched word in their name or brand stay.
 * Then cheapest first, in the unit most of them are priced in: coffee by the kilo before
 * coffee capsules by the piece.
 */
export function pickProducts(storeId: string, query: string, products: Omit<ShelfProduct, "storeId">[]): ShelfProduct[] {
  const hits = products.filter((p) => fuzzyIncludes(query, `${p.title} ${p.brand ?? ""}`));
  const units = new Map<string, number>();
  for (const p of hits) units.set(p.comparePrice.unit, (units.get(p.comparePrice.unit) ?? 0) + 1);
  const usual = [...units].sort((a, b) => b[1] - a[1])[0]?.[0];
  return hits
    .sort(
      (a, b) =>
        Number(b.comparePrice.unit === usual) - Number(a.comparePrice.unit === usual) ||
        a.comparePrice.value - b.comparePrice.value ||
        a.title.localeCompare(b.title, "sv"),
    )
    .slice(0, MAX_HITS)
    .map((p) => ({ storeId, ...p }));
}

/**
 * What a thing costs on the shelf in one store, from the store's own search: asked when a
 * person wants to know, never in advance. `storeId` is one of the stores that can be asked.
 */
export async function shelfPrices(storeId: string, query: string, fetcher: typeof fetch = fetch): Promise<ShelfProduct[]> {
  const chain = PRICE_SEARCH[storeId];
  if (!chain) throw new PriceError(400, "This store's prices cannot be looked up");
  let json: unknown;
  try {
    const res = await fetcher(searchUrl(chain, query), {
      headers: { accept: "application/json", "user-agent": "Mozilla/5.0 (compatible; price-lookup)" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    json = await res.json();
  } catch (e) {
    console.error(`${chain}: price search failed:`, e instanceof Error ? e.message : e);
    throw new PriceError(502, "The store did not answer");
  }
  return pickProducts(storeId, query, parseProducts(json));
}

/**
 * Whether one more request fits in what `key` may make: at most `max` in `windowMs`. Kept in
 * this server's memory, so it holds back one eager visitor on one server; it is not a wall.
 */
const recent = new Map<string, number[]>();
export function allow(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  if (recent.size > 5000) recent.clear();
  const times = (recent.get(key) ?? []).filter((t) => now - t < windowMs);
  if (times.length >= max) {
    recent.set(key, times);
    return false;
  }
  recent.set(key, [...times, now]);
  return true;
}
