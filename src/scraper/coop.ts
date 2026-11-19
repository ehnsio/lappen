import type { Offer } from "./axfood";

/**
 * Coop's stores set their own offers, differing by kind of store and by region, so each
 * store's page is read. The page asks Coop's own services for its store list and for a
 * store's offers; the import opens the pages in a browser and reads the answers the
 * pages get (see scripts/import-deals.ts). Coop's robots.txt leaves these pages open.
 */
export const COOP_STORES_PAGE = "https://www.coop.se/butiker-erbjudanden/";

/** What the stores page asks for: every store, with where it is. */
export const isCoopStoreList = (url: string) => /\/external\/store\/stores\/map\b/.test(url);
/** What a store's page asks for: that store's offers. */
export const isCoopOffers = (url: string) => /\/dke\/offers\/sorting-groups\/\d+/.test(url);

/** `path` is the store page's address on coop.se: "/butiker-erbjudanden/coop/coop-krylbo/". */
export const coopStoreUrl = (path: string) => `https://www.coop.se${path}`;

const IMAGE_HOST = "res.cloudinary.com";

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.replace(/\s+/g, " ").trim() : null;

/** Coop ends its short texts with a full stop: "400 g." */
const noStop = (value: string | null) => value?.replace(/\.$/, "").trim() || null;

/** 79.9 → "79,90"; 29 → "29". */
const kr = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(2).replace(".", ","));

export interface CoopStore {
  id: string;
  chain: "Coop";
  name: string;
  address: string | null;
  zip: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  path: string;
}

/** The stores in Coop's store list. Entries without a number, a name or a page of their own are skipped. */
export function parseCoopStores(json: unknown): CoopStore[] {
  if (!Array.isArray(json)) throw new Error("Coop: unexpected store list");
  const stores: CoopStore[] = [];
  for (const s of json as Record<string, unknown>[]) {
    const ledger = text(s?.ledgerAccountNumber);
    const name = text(s?.name);
    const path = text(s?.url);
    if (!ledger || !/^\d+$/.test(ledger) || !name || !path || !/^\/butiker-erbjudanden\/[a-z0-9-]+\/[a-z0-9-]+\/$/.test(path)) continue;
    const lat = typeof s.latitude === "number" && s.latitude >= 54 && s.latitude <= 70 ? s.latitude : null;
    const lng = typeof s.longitude === "number" && s.longitude >= 10 && s.longitude <= 25 ? s.longitude : null;
    stores.push({
      id: `coop-${ledger}`,
      chain: "Coop",
      name,
      address: text(s.address),
      zip: text(s.postalCode),
      city: text(s.city),
      // A store somewhere outside Sweden is a store with a mistyped position: better unknown.
      lat: lat !== null && lng !== null ? lat : null,
      lng: lat !== null && lng !== null ? lng : null,
      path,
    });
  }
  return stores;
}

interface RawPrice {
  termStyle?: unknown;
  discountValue?: unknown;
  quantity?: unknown;
  unit?: unknown;
  isMemberPrice?: unknown;
  buyAmount?: unknown;
  payAmount?: unknown;
  steps?: { discountValue?: unknown; quantity?: unknown }[];
}
interface RawOffer {
  id?: unknown;
  campaignStartDate?: unknown;
  campaignEndDate?: unknown;
  priceInformation?: RawPrice | null;
  unifiedSplash?: { prefix?: unknown; value?: unknown; suffix?: unknown } | null;
  content?: Record<string, unknown> | null;
}

const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null);

/** The offer as shown to people: "2 för 15 kr", "79,90 kr/kg", "5 för 55 kr · 10 för 100 kr". */
function offerText(o: RawOffer): string | null {
  const p = o.priceInformation ?? {};
  const value = num(p.discountValue);
  const quantity = num(p.quantity) ?? 1;
  const unit = text(p.unit) ?? "st";
  switch (p.termStyle) {
    case "Discount Price":
      if (!value) return null;
      return quantity > 1 ? `${quantity} för ${kr(value)} kr` : `${kr(value)} kr/${unit}`;
    case "Ladder Deal": {
      const steps = (p.steps ?? []).flatMap((s) => {
        const v = num(s?.discountValue);
        const q = num(s?.quantity);
        return v && q ? [`${q} för ${kr(v)} kr`] : [];
      });
      return steps.length > 0 ? steps.join(" · ") : null;
    }
    case "Percentage Off":
      if (!value) return null;
      return quantity > 1 ? `${kr(value)} % rabatt vid köp av ${quantity}` : `${kr(value)} % rabatt`;
    case "Buy X, Pay Y": {
      const buy = num(p.buyAmount);
      const pay = num(p.payAmount);
      return buy && pay ? `Köp ${buy}, betala för ${pay}` : null;
    }
    default: {
      // A kind of offer not seen before: say what Coop's own price tag says.
      const tag = [o.unifiedSplash?.prefix, o.unifiedSplash?.value, o.unifiedSplash?.suffix].map(text).filter(Boolean).join(" ");
      return tag ? tag.replace(/:-/g, " kr") : null;
    }
  }
}

/** "72,50/kg." → "72,50 kr/kg"; "125kr/kg." → "125 kr/kg". */
export function formatCoopComparePrice(value: string): string {
  return value
    .replace(/\.$/, "")
    .replace(/(\d)\s*kr\s*\//g, "$1/")
    .replace(/(\d)-(\d)/g, "$1–$2")
    .replace(/(\d)\//g, "$1 kr/")
    .trim();
}

function picture(value: unknown): string | null {
  const raw = text(value);
  if (!raw) return null;
  try {
    const url = new URL(raw.startsWith("//") ? `https:${raw}` : raw);
    // Only from Coop's own corner of the image server.
    return url.protocol === "https:" && url.hostname === IMAGE_HOST && url.pathname.startsWith("/coopsverige/") ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * Turns what a store's page gets as its offers into offers. They come grouped by
 * department, with one group that has them all; each offer is taken once.
 * Rows missing a title, dates or a price that can be put in words are skipped.
 * A store without offers this week gives none.
 */
export function parseCoopOffers(json: unknown): Offer[] {
  // A store with no offers this week gets an empty answer: {}.
  if (json && typeof json === "object" && !Array.isArray(json) && Object.keys(json).length === 0) return [];
  const groups = (json as { sortingGroups?: unknown } | null)?.sortingGroups;
  if (!Array.isArray(groups)) throw new Error("Coop: unexpected offers, no sortingGroups list");

  const byId = new Map<string, RawOffer>();
  for (const g of groups as { offers?: unknown }[]) {
    if (!Array.isArray(g?.offers)) continue;
    for (const o of g.offers as RawOffer[]) {
      const id = text(o?.id);
      if (id && !byId.has(id)) byId.set(id, o);
    }
  }

  const offers: Offer[] = [];
  for (const [id, o] of byId) {
    const c = o.content ?? {};
    const title = text(c.title);
    const offer = offerText(o);
    const date = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
    const validFrom = date(o.campaignStartDate);
    const validTo = date(o.campaignEndDate);
    if (!title || !offer || !validFrom || !validTo) continue;
    const brand = text(c.brand);
    const compare = text(c.comparativePriceText);
    offers.push({
      chain: "Coop",
      key: id,
      title,
      // Fruit has the countries here, and flowers a lone full stop.
      brand: brand && /\p{L}/u.test(brand) ? brand : null,
      volume: noStop(text(c.amountInformation)),
      offer,
      validFrom,
      validTo,
      memberOnly: o.priceInformation?.isMemberPrice === true,
      image: picture(c.imageUrl),
      description: noStop(text(c.description)),
      comparePrice: compare ? formatCoopComparePrice(compare) : null,
      regularPrice: null,
      save: null,
      limit: noStop(text(c.dealOfferLimitText)),
    });
  }
  return offers;
}
