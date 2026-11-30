import type { Chain } from "@/core/types";

/**
 * Willys and Hemköp are both Axfood chains on the same web platform. Their
 * offer pages load one JSON document per store.
 *
 * Willys' offers are almost identical between stores of the same kind (about one differs),
 * so one store per kind stands in for all of them. Willys Hemma, the small Willys stores,
 * has its own offers.
 *
 * Hemköp's stores run local offers of their own next to the chain's: two Stockholm stores
 * differed by nine offers in one week. So every Hemköp store is read (see `parseHemkopStores`).
 */
export const AXFOOD: Partial<Record<Chain, { host: string; store: string }>> = {
  Willys: { host: "www.willys.se", store: "2110" },
  "Willys Hemma": { host: "www.willys.se", store: "2853" },
};

const HEMKOP_HOST = "www.hemkop.se";

const campaignsUrl = (host: string, store: string) =>
  `https://${host}/search/campaigns/offline?q=${store}&type=PERSONAL_GENERAL&page=0&size=500`;

export function offersUrl(chain: Chain): string {
  const site = AXFOOD[chain];
  if (!site) throw new Error(`No offer source for ${chain}`);
  return campaignsUrl(site.host, site.store);
}

/** Every Hemköp store, with where it is: what the site's own store picker reads. */
export const HEMKOP_STORES_URL = `https://${HEMKOP_HOST}/axfood/rest/store`;

/** `path` is Hemköp's number for the store: "4129". */
export const hemkopOffersUrl = (path: string) => campaignsUrl(HEMKOP_HOST, path);

export interface HemkopStore {
  id: string;
  chain: "Hemköp";
  name: string;
  address: string | null;
  zip: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  path: string;
}

/** The stores in Hemköp's store list. Entries without a number or a name are skipped. */
export function parseHemkopStores(json: unknown): HemkopStore[] {
  if (!Array.isArray(json)) throw new Error("Hemköp: unexpected store list");
  const stores = new Map<string, HemkopStore>();
  for (const s of json as Record<string, unknown>[]) {
    const number = text(s?.storeId);
    const name = text(s?.name);
    if (!number || !/^\d{1,10}$/.test(number) || !name) continue;
    const address = (s.address ?? {}) as Record<string, unknown>;
    const point = (s.geoPoint ?? {}) as Record<string, unknown>;
    const lat = typeof point.latitude === "number" && point.latitude >= 54 && point.latitude <= 70 ? point.latitude : null;
    const lng = typeof point.longitude === "number" && point.longitude >= 10 && point.longitude <= 25 ? point.longitude : null;
    stores.set(number, {
      id: `hemkop-${number}`,
      chain: "Hemköp",
      name,
      address: text(address.line1),
      zip: text(address.postalCode),
      city: text(address.town),
      // A store somewhere outside Sweden is a store with a mistyped position: better unknown.
      lat: lat !== null && lng !== null ? lat : null,
      lng: lat !== null && lng !== null ? lng : null,
      path: number,
    });
  }
  return [...stores.values()];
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

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.replace(/\s+/g, " ").trim() : null;
}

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
