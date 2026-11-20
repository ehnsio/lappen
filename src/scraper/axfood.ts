import { unitName } from "@/core/price";
import type { Chain, ShelfProduct } from "@/core/types";

/**
 * Willys and Hemköp are both Axfood chains on the same web platform. Their
 * offer pages load one JSON document per store; offers are almost identical
 * between stores of the same kind (about one differs), so one store per kind
 * stands in for all of them. Willys Hemma, the small Willys stores, has its own offers.
 */
export const AXFOOD: Partial<Record<Chain, { host: string; store: string }>> = {
  Willys: { host: "www.willys.se", store: "2110" },
  "Willys Hemma": { host: "www.willys.se", store: "2853" },
  Hemköp: { host: "www.hemkop.se", store: "4127" },
};

export function offersUrl(chain: Chain): string {
  const site = AXFOOD[chain];
  if (!site) throw new Error(`No offer source for ${chain}`);
  return `https://${site.host}/search/campaigns/offline?q=${site.store}&type=PERSONAL_GENERAL&page=0&size=500`;
}

export interface Offer {
  chain: Chain;
  /** The store's own id for the offer, where it has one. */
  key?: string;
  title: string;
  brand: string | null;
  volume: string | null;
  /** The offer as shown to people: "2 för 89 kr", "69,90 kr/kg". */
  offer: string;
  /** ISO dates, inclusive. */
  validFrom: string;
  validTo: string;
  memberOnly: boolean;
  image: string | null;
  description: string | null;
  comparePrice: string | null;
  regularPrice: string | null;
  save: string | null;
  limit: string | null;
}

/** Pictures are only taken from the stores' own image servers. */
const IMAGE_HOSTS = new Set(["assets.axfood.se", "res.cloudinary.com"]);

function imageUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && IMAGE_HOSTS.has(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
}

/** "69:90 kr/kg" → "69,90 kr/kg"; "129,00-143,33/kg" → "129–143,33 kr/kg". */
export function formatComparePrice(value: string): string {
  let s = value.replace(/(\d):(\d)/g, "$1,$2").replace(/,00(?!\d)/g, "").replace(/(\d)-(\d)/g, "$1–$2");
  if (!/\bkr\b/.test(s)) s = s.replace(/(\d)\s*\//, "$1 kr/");
  return s.replace(/\s+/g, " ").trim();
}

/** "Välj & blanda! 2 för 50,00 +pant" → "2 för 50 kr +pant"; "69,90/st " → "69,90 kr/st". */
export function formatOffer(label: string): string {
  let s = label
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^Välj & blanda!\s*/i, "")
    .replace(/,00(?!\d)/g, "");
  // Willys leaves out the currency; add it after the price, which is the last number.
  if (!/\bkr\b/.test(s)) s = s.replace(/(\d+(?:,\d+)?)(?!.*\d)/, "$1 kr");
  return s;
}

/** "16/11-2026" → "2026-11-16". */
function isoDate(value: unknown): string | null {
  const m = typeof value === "string" ? /^(\d{2})\/(\d{2})-(\d{4})$/.exec(value) : null;
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.replace(/\s+/g, " ").trim() : null;

/** Brands arrive in capitals from Willys ("ARLA") and mixed from Hemköp ("Garant"). */
const brandCase = (brand: string) =>
  brand === brand.toUpperCase() ? brand.toLowerCase().replace(/(^|[\s,/-])\p{L}/gu, (c) => c.toUpperCase()) : brand;

interface RawPromotion {
  description?: unknown;
  comparePrice?: unknown;
  savePrice?: unknown;
  redeemLimitLabel?: unknown;
  cartLabel?: unknown;
  startDate?: unknown;
  endDate?: unknown;
  campaignType?: unknown;
}
interface RawResult {
  name?: unknown;
  manufacturer?: unknown;
  displayVolume?: unknown;
  priceNoUnit?: unknown;
  priceUnit?: unknown;
  image?: { url?: unknown } | null;
  potentialPromotions?: RawPromotion[];
}

/** Turns one chain's offers document into offers. Rows missing a title, an offer or dates are skipped. */
export function parseOffers(chain: Chain, json: unknown): Offer[] {
  const results = (json as { results?: unknown } | null)?.results;
  if (!Array.isArray(results)) throw new Error(`${chain}: unexpected response, no results list`);

  const offers: Offer[] = [];
  for (const r of results as RawResult[]) {
    const p = r?.potentialPromotions?.[0];
    const title = text(r?.name);
    const label = text(p?.cartLabel);
    const validFrom = isoDate(p?.startDate);
    const validTo = isoDate(p?.endDate);
    if (!p || !title || !label || !validFrom || !validTo) continue;
    const brand = text(r.manufacturer);
    const volume = text(r.displayVolume);
    const compare = text(p.comparePrice);
    const price = text(r.priceNoUnit);
    const unit = text(r.priceUnit);
    offers.push({
      chain,
      title,
      brand: brand ? brandCase(brand) : null,
      // "Styck" says nothing about the size.
      volume: volume && volume.toLowerCase() !== "styck" ? volume : null,
      offer: formatOffer(label),
      validFrom,
      validTo,
      memberOnly: p.campaignType === "LOYALTY",
      image: imageUrl(r.image?.url),
      description: text(p.description),
      comparePrice: compare ? formatComparePrice(compare) : null,
      regularPrice: price && unit ? `${price.replace(/,00$/, "")} ${unit}` : null,
      save: text(p.savePrice)?.replace(/,00(?!\d)/g, "") ?? null,
      limit: text(p.redeemLimitLabel),
    });
  }
  return offers;
}

/**
 * A chain's own product search, as its web shop shows it to a visitor, cheapest per kilo
 * or litre first: what is asked when someone wants to know what a thing costs off offer.
 * One request per search a person makes; nothing is read in advance.
 */
export function searchUrl(chain: Chain, query: string): string {
  const site = AXFOOD[chain];
  if (!site) throw new Error(`No product search for ${chain}`);
  return `https://${site.host}/search?q=${encodeURIComponent(query)}&size=100&page=0&sort=${encodeURIComponent("compareprice:asc")}`;
}

interface RawProduct {
  name?: unknown;
  manufacturer?: unknown;
  displayVolume?: unknown;
  price?: unknown;
  comparePrice?: unknown;
  comparePriceUnit?: unknown;
  image?: { url?: unknown } | null;
}

/**
 * The products a search found, in the store's order, with their ordinary price: an offer
 * running on one is left to the offers. Products without a price per unit are skipped,
 * since that price is what they are listed for.
 */
export function parseProducts(json: unknown): Omit<ShelfProduct, "storeId">[] {
  const results = (json as { results?: unknown } | null)?.results;
  if (!Array.isArray(results)) throw new Error("Unexpected response, no results list");

  const products: Omit<ShelfProduct, "storeId">[] = [];
  for (const r of results as RawProduct[]) {
    const title = text(r?.name);
    const price = text(r?.price);
    const unit = text(r?.comparePriceUnit);
    const compare = /^(\d[\d\s\u00a0]*(?:,\d+)?)/.exec(text(r?.comparePrice) ?? "");
    const value = compare ? Number(compare[1].replace(/[\s\u00a0]/g, "").replace(",", ".")) : NaN;
    if (!title || !price || !unit || !/^\p{L}{1,8}$/u.test(unit) || !(value > 0)) continue;
    const brand = text(r.manufacturer);
    const volume = text(r.displayVolume);
    products.push({
      title,
      brand: brand ? brandCase(brand) : null,
      volume: volume && volume.toLowerCase() !== "styck" ? volume : null,
      price: price.replace(/,00(?!\d)/g, ""),
      comparePrice: { value, unit: unitName(unit) },
      image: imageUrl(r.image?.url),
    });
  }
  return products;
}
