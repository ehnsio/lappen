import type { Offer } from "./axfood";

/**
 * Every ICA store is run by its own owner and sets its own offers, so there is no offer
 * list for the chain: each store's offers page is read.
 *
 * The offers are in the page itself, as data the page's own script reads:
 * `window.__INITIAL_DATA__`, which also says where the store is. ICA's robots.txt leaves
 * these pages open, but its site only answers browsers, so the pages are opened in one
 * (see scripts/import-deals.ts).
 */
export const ICA_SITEMAP = "https://www.ica.se/butiker/sitemap.xml";

/** `path` is the last part of the page's address: "ica-kvantum-kungsholmen-1004599". */
export const icaOffersUrl = (path: string) => `https://www.ica.se/erbjudanden/${path}/`;

/** The offers pages of every store, from ICA's list of its store pages. */
export function icaStorePaths(sitemap: string): string[] {
  const paths = [...sitemap.matchAll(/<loc>\s*https:\/\/www\.ica\.se\/erbjudanden\/([a-z0-9-]+-\d+)\/?\s*<\/loc>/g)].map((m) => m[1]);
  return [...new Set(paths)].sort();
}

export interface IcaStore {
  id: string;
  chain: "ICA";
  name: string;
  address: string | null;
  zip: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  path: string;
}

/** Which store a page is for and where it is. Null when the page does not say. */
export function parseIcaStore(data: unknown, path: string): IcaStore | null {
  const s = (data as { headerStore?: { activeStore?: Record<string, unknown> | null } } | null)?.headerStore?.activeStore;
  const account = text(s?.accountNumber);
  const name = text(s?.marketingName) ?? text(s?.name);
  if (!s || !account || !/^\d+$/.test(account) || !name || !path.endsWith(`-${account}`)) return null;
  const coordinate = (value: unknown, min: number, max: number) => {
    const n = typeof value === "string" || typeof value === "number" ? Number(value) : NaN;
    return Number.isFinite(n) && n >= min && n <= max ? n : null;
  };
  const lat = coordinate(s.latitude, 54, 70);
  const lng = coordinate(s.longitude, 10, 25);
  return {
    id: `ica-${account}`,
    chain: "ICA",
    name,
    address: text(s.visitingAddress),
    zip: text(s.visitingZipCode),
    city: text(s.visitingCity),
    // A store somewhere outside Sweden is a store with a mistyped position: better unknown.
    lat: lat !== null && lng !== null ? lat : null,
    lng: lat !== null && lng !== null ? lng : null,
    path,
  };
}

/**
 * ICA lists some stores it publishes nothing for: ones not opened yet, closed for the
 * season or shut for good. Their page knows the store's name and number and nothing else:
 * no address, no place on the map and no offers. There is nothing to read, and nothing wrong.
 */
export function isIcaStoreUnpublished(data: unknown, path: string): boolean {
  const d = data as {
    headerStore?: { activeStore?: Record<string, unknown> | null };
    epi?: { jsonData?: { storeInfoModel?: { accountNumber?: unknown } | null } };
    offers?: { weeklyOffers?: unknown };
  } | null;
  const account = d?.epi?.jsonData?.storeInfoModel?.accountNumber;
  const known = typeof account === "string" && /^\d+$/.test(account) && path.endsWith(`-${account}`);
  const noStore = Object.keys(d?.headerStore?.activeStore ?? {}).length === 0;
  const noOffers = Array.isArray(d?.offers?.weeklyOffers) && d.offers.weeklyOffers.length === 0;
  return known && noStore && noOffers;
}

const IMAGE_HOST = "assets.icanet.se";

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.replace(/\s+/g, " ").trim() : null;

/** "163:40-166:67/kg" → "163,40–166,67 kr/kg"; "16:67/liter + pant" → "16,67 kr/liter + pant". */
export function formatIcaComparePrice(value: string): string {
  return value
    .replace(/(\d):(\d\d)/g, "$1,$2")
    .replace(/,00(?!\d)/g, "")
    .replace(/(\d)-(\d)/g, "$1–$2")
    .replace(/(\d)\//g, "$1 kr/")
    .replace(/\s+/g, " ")
    .trim();
}

/** "34,60-36,10" → "34,60–36,10 kr". */
const regularPrice = (value: string) => `${value.replace(/,00(?!\d)/g, "").replace(/(\d)-(\d)/g, "$1–$2")} kr`;

interface RawOffer {
  id?: unknown;
  details?: {
    name?: unknown;
    brand?: unknown;
    packageInformation?: unknown;
    mechanicInfo?: unknown;
    customerInformation?: unknown;
  } | null;
  validTo?: unknown;
  comparisonPrice?: unknown;
  restriction?: unknown;
  stores?: { regularPrice?: unknown }[] | null;
  picture?: { baseUrl?: unknown; fileName?: unknown } | null;
  traits?: unknown;
}

/**
 * Only from ICA's own image server, and only a plain file name. For most offers the address
 * goes on after the server's name: a stray slash, or instructions for laying the pictures of
 * several products in the offer over each other. None of that is used: the offer's own
 * picture is shown alone, at the size the list wants.
 */
function picture(p: RawOffer["picture"]): string | null {
  const file = text(p?.fileName);
  const base = typeof p?.baseUrl === "string" ? p.baseUrl : "";
  const ours = base === `https://${IMAGE_HOST}` || base.startsWith(`https://${IMAGE_HOST}/`);
  if (!file || !/^[\w-]+$/.test(file) || !ours) return null;
  return `https://${IMAGE_HOST}/c_lpad,q_auto,f_auto,w_200,h_200/${file}`;
}

/**
 * Turns the data of one store's offers page into offers. The page does not say when an
 * offer started, so it counts from `today`, the day it was first seen.
 * Rows missing a title, an offer or an end date are skipped, as are offers already over.
 */
export function parseIcaOffers(data: unknown, today: string): Offer[] {
  const list = (data as { offers?: { weeklyOffers?: unknown } } | null)?.offers?.weeklyOffers;
  if (!Array.isArray(list)) throw new Error("ICA: unexpected page data, no weeklyOffers list");

  const offers: Offer[] = [];
  for (const r of list as RawOffer[]) {
    const title = text(r?.details?.name);
    const offer = text(r?.details?.mechanicInfo);
    const validTo = typeof r?.validTo === "string" && /^\d{4}-\d{2}-\d{2}/.test(r.validTo) ? r.validTo.slice(0, 10) : null;
    const id = text(r?.id);
    if (!title || !offer || !validTo || !id || validTo < today) continue;
    const brand = text(r.details?.brand);
    const volume = text(r.details?.packageInformation);
    const compare = text(r.comparisonPrice);
    const regular = text(r.stores?.[0]?.regularPrice);
    const traits: unknown[] = Array.isArray(r.traits) ? r.traits : [];
    offers.push({
      chain: "ICA",
      // ICA numbers its offers, which says "the same offer" better than its wording does.
      key: id,
      title,
      // Fruit has the country here, sometimes only a stray comma.
      brand: brand && /\p{L}/u.test(brand) ? brand : null,
      // A bare "kg" only repeats what the offer says.
      volume: volume && /\d/.test(volume) ? volume : null,
      offer,
      validFrom: today,
      validTo,
      // "Stammis" is the loyalty programme; "Klipp" is a coupon its members load onto their card.
      memberOnly: traits.includes("Stammis") || traits.includes("Klipp"),
      image: picture(r.picture),
      description: text(r.details?.customerInformation),
      comparePrice: compare ? formatIcaComparePrice(compare) : null,
      regularPrice: regular ? regularPrice(regular) : null,
      save: null,
      limit: text(r.restriction),
    });
  }
  return offers;
}
