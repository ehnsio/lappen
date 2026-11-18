import type { Offer } from "./axfood";

/**
 * Lidl's offers are the same in every store: the site never asks which store, and each
 * product is listed for all of Lidl's regions at one price. Its front page links to the
 * week's offer pages ("Måndag-söndag", "Torsdag-söndag", "Lidl Plus-erbjudanden" and so
 * on, each with its dates), and each page carries its products as data in the page.
 * The pages are plain ones, fetched as they are; Lidl's robots.txt leaves them open.
 */
export const LIDL_HOME = "https://www.lidl.se/";
const IMAGE_HOST = "www.lidl.se";

const entities: Record<string, string> = { amp: "&", quot: '"', lt: "<", gt: ">", apos: "'", nbsp: " " };
/** Turns "&amp;", "&ouml;" and "&#39;" back into the characters they stand for. */
function unescape(html: string): string {
  const named: Record<string, string> = { ...entities, aring: "å", auml: "ä", ouml: "ö", Aring: "Å", Auml: "Ä", Ouml: "Ö", eacute: "é", times: "×" };
  return html.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, code: string) => {
    if (code[0] !== "#") return named[code] ?? whole;
    const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return Number.isFinite(n) ? String.fromCodePoint(n) : whole;
  });
}

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.replace(/\s+/g, " ").trim() : null;

export interface LidlPage {
  /** "Måndag-söndag". */
  name: string;
  url: string;
  /** ISO dates, inclusive. */
  from: string;
  to: string;
}

/**
 * This week's offer pages, from the front page. Only pages with a first and a last day are
 * offers on groceries; the ones that say "Från 16/11" are clothes, tools and toys that are
 * sold while they last. Pages for a later week are left for that week.
 */
export function lidlOfferPages(html: string, today: string): LidlPage[] {
  const [year, month] = today.split("-").map(Number);
  // A day and month without a year: the year that puts it nearest today.
  const iso = (day: number, mon: number) => {
    const y = mon - month > 6 ? year - 1 : month - mon > 6 ? year + 1 : year;
    return `${y}-${String(mon).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  };
  // The Sunday that ends the week today is in.
  const sunday = new Date(`${today}T12:00:00Z`);
  sunday.setUTCDate(sunday.getUTCDate() + ((7 - sunday.getUTCDay()) % 7));
  const weekEnd = sunday.toISOString().slice(0, 10);

  const pages = new Map<string, LidlPage>();
  for (const [tag] of html.matchAll(/<[^<>]*\bhref="\/c\/store\/[a-z0-9-]+\/a\d+"[^<>]*>/g)) {
    const attr = (name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
    const href = attr("href")!;
    const range = /^(\d{1,2})\/(\d{1,2})-(\d{1,2})\/(\d{1,2})$/.exec(attr("subheadline") ?? "");
    const name = text(unescape(attr("headline") ?? ""));
    if (!range || !name) continue;
    const from = iso(Number(range[1]), Number(range[2]));
    const to = iso(Number(range[3]), Number(range[4]));
    if (to < today || from > weekEnd) continue;
    pages.set(href, { name, url: `https://www.lidl.se${href}`, from, to });
  }
  return [...pages.values()];
}

interface RawPrice {
  price?: unknown;
  oldPrice?: unknown;
  basePrice?: { text?: unknown } | null;
  packaging?: { text?: unknown } | null;
}
interface RawProduct {
  productId?: unknown;
  title?: unknown;
  brand?: { name?: unknown; showBrand?: unknown } | null;
  image?: unknown;
  price?: RawPrice | null;
  lidlPlus?: { price?: RawPrice | null }[] | null;
  keyfacts?: { description?: unknown } | null;
  storeStartDate?: unknown;
  storeEndDate?: unknown;
}

/** 69.9 → "69,90"; 25 → "25". */
const kr = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(2).replace(".", ","));

/** The day in Sweden of a moment given in seconds since 1970. */
function day(seconds: unknown): string | null {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) return null;
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm" }).format(new Date(seconds * 1000));
}

/** "ARLA" → "Arla"; a brand already in mixed case is left as it is. */
const brandCase = (brand: string) =>
  brand === brand.toUpperCase() ? brand.toLowerCase().replace(/(^|[\s,/-])\p{L}/gu, (c) => c.toUpperCase()) : brand;

function picture(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === IMAGE_HOST && url.pathname.startsWith("/assets/") ? url.href : null;
  } catch {
    return null;
  }
}

/** What a price says: the offer in words, the price per kilo or litre, and what it cost before. */
function priced(p: RawPrice | null | undefined) {
  const price = typeof p?.price === "number" && p.price > 0 ? p.price : null;
  if (!price) return null;
  const base = text(p?.basePrice?.text);
  // "/kg (Ca 1,2 kg)": the price is per kilo. "29,80 kr/kg": the price is for a pack, and this is what a kilo comes to.
  const perUnit = base ? /^\/\s*([\p{L}]+)/u.exec(base)?.[1] : undefined;
  const old = typeof p?.oldPrice === "number" && p.oldPrice > price ? p.oldPrice : null;
  return {
    offer: `${kr(price)} kr/${perUnit ?? "st"}`,
    comparePrice: base && !perUnit ? base.replace(/,00(?!\d)/g, "").replace(/(\d)-(\d)/g, "$1–$2") : null,
    regularPrice: old ? `${kr(old)} kr` : null,
    // "(Ca 1,2 kg)" says how big a piece sold by the kilo is.
    size: text(p?.packaging?.text) ?? (perUnit && base ? (/\(\s*(ca[^)]*)\)?/i.exec(base)?.[1].trim() ?? null) : null),
  };
}

/**
 * Turns one offer page into offers. `page` gives the dates for products that carry none.
 * A product with a price for everyone and a lower one with Lidl Plus is two offers.
 * Rows missing a title, a price or dates are skipped.
 */
export function parseLidlOffers(html: string, page: Pick<LidlPage, "from" | "to">): Offer[] {
  const offers: Offer[] = [];
  for (const [, raw] of html.matchAll(/\sdata-grid-data="([^"]+)"/g)) {
    let p: RawProduct;
    try {
      p = JSON.parse(unescape(raw)) as RawProduct;
    } catch {
      continue;
    }
    const title = text(p?.title);
    const id = typeof p?.productId === "number" || typeof p?.productId === "string" ? String(p.productId) : null;
    if (!title || !id) continue;
    const brand = p.brand?.showBrand === false ? null : text(p.brand?.name);
    // What the page says under the product: "Ursprung: Spanien", "Max 3 förp./hushåll".
    const facts = [...unescape(typeof p.keyfacts?.description === "string" ? p.keyfacts.description : "").matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)]
      .map(([, li]) => text(li.replace(/<[^>]+>/g, " ")))
      .filter((f): f is string => !!f);
    const limit = facts.find((f) => /^max\b/i.test(f)) ?? null;
    const rest = facts.filter((f) => f !== limit);
    const validFrom = day(p.storeStartDate) ?? page.from;
    const validTo = day(p.storeEndDate) ?? page.to;

    const add = (price: RawPrice | null | undefined, memberOnly: boolean) => {
      const said = priced(price);
      if (!said) return;
      offers.push({
        chain: "Lidl",
        key: `${id}${memberOnly ? "-plus" : ""}`,
        title,
        brand: brand ? brandCase(brand) : null,
        volume: said.size,
        offer: said.offer,
        validFrom,
        validTo,
        memberOnly,
        image: picture(p.image),
        description: rest.length > 0 ? rest.join(" · ") : null,
        comparePrice: said.comparePrice,
        regularPrice: said.regularPrice,
        save: null,
        limit,
      });
    };
    add(p.price, false);
    add(p.lidlPlus?.[0]?.price, true);
  }
  return offers;
}
