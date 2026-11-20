import { STORE_ID_PATTERN, type Deal, type KnownPrice, type StoreRef } from "./types";

/** What something costs per kilo, litre or piece: the price that can be set against another pack size. */
export interface UnitPrice {
  value: number;
  /** "kg", "l", "st", and now and then what else a store compares by: "tvätt", "m". */
  unit: string;
}

const amount = (text: string) => Number(text.replace(/[\s ]/g, "").replace(",", "."));
const round = (value: number) => Math.round(value * 100) / 100;

/** The stores write a litre three ways, and a metre two. */
export function unitName(unit: string): string {
  const u = unit.toLowerCase();
  if (u === "liter" || u === "lit") return "l";
  return u === "meter" ? "m" : u;
}

/** What the store itself says: "163,40–166,67 kr/kg". The lower end of a range. */
function stated(text: string | null | undefined): UnitPrice | null {
  const m = /(\d[\d\s ]*(?:,\d+)?)(?:\s*–\s*[\d\s ,]+)?\s*kr\s*\/\s*(\p{L}+)/u.exec(text ?? "");
  if (!m) return null;
  const value = amount(m[1]);
  return Number.isFinite(value) && value > 0 ? { value, unit: unitName(m[2]) } : null;
}

/**
 * A pack's size in kilos or litres: "500g", "1,5 l", "33 cl". Null when it is not one
 * exact size: a range ("450-500g"), several sizes, "ca 1,6 kg", or a count ("40p").
 */
export function packSize(volume: string | null | undefined): { amount: number; unit: "kg" | "l" } | null {
  const m = /^(\d+(?:[.,]\d+)?)\s*(kg|g|liter|l|dl|cl|ml)\.?$/i.exec((volume ?? "").trim());
  if (!m) return null;
  const n = Number(m[1].replace(",", "."));
  const unit = m[2].toLowerCase();
  const per = { kg: 1, g: 1000, liter: 1, l: 1, dl: 10, cl: 100, ml: 1000 }[unit];
  if (!per || !(n > 0)) return null;
  return { amount: n / per, unit: unit === "kg" || unit === "g" ? "kg" : "l" };
}

/** What one piece costs at the offer: 12,95 from "12,95 kr/st", 8,33 from "3 för 25 kr". */
function piecePrice(offer: string): number | null {
  const one = /^(\d+(?:,\d+)?)\s*kr\s*\/\s*st\b/i.exec(offer);
  if (one) return amount(one[1]);
  const many = /^(\d+)\s*för\s*(\d+(?:,\d+)?)\s*kr\b/i.exec(offer);
  return many && Number(many[1]) > 0 ? amount(many[2]) / Number(many[1]) : null;
}

/**
 * What an offer costs per kilo, litre or piece. The store's own comparison price when it
 * gives one; otherwise worked out, where that can be done without guessing: an offer that
 * is itself per kilo or litre, or a price per piece for a pack of one exact size.
 */
export function comparePriceOf(deal: Pick<Partial<Deal>, "comparePrice" | "offer" | "volume">): UnitPrice | null {
  const said = stated(deal.comparePrice);
  if (said) return said;
  const offer = (deal.offer ?? "").trim();
  const direct = /^(\d+(?:,\d+)?)\s*kr\s*\/\s*(kg|liter|l)\b/i.exec(offer);
  if (direct) return { value: amount(direct[1]), unit: unitName(direct[2]) };
  const piece = piecePrice(offer);
  const size = packSize(deal.volume);
  return piece && size ? { value: round(piece / size.amount), unit: size.unit } : null;
}

/** 27.8 → "27,80"; 19 → "19". */
export const kronor = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(2).replace(".", ","));

/** "27,80 kr/kg". */
export const formatUnitPrice = (price: UnitPrice) => `${kronor(price.value)} kr/${price.unit}`;

/** What someone typed as a price: "27,90", "27.9", "28 kr". Null when it is not a price. */
export function parsePrice(text: string): number | null {
  const m = /^(\d{1,5})(?:[.,](\d{1,2}))?\s*(?:kr)?$/i.exec(text.trim());
  if (!m) return null;
  const value = Number(`${m[1]}.${m[2] ?? "0"}`);
  return value > 0 ? value : null;
}

/** A unit a known price can be in: a short word, as the stores write them. */
export const PRICE_UNIT_PATTERN = /^[a-zåäö]{1,8}$/;

/** A known price as it may be stored: checked and trimmed, or null when it is not one. */
export function cleanKnownPrice(price: unknown): KnownPrice | null {
  const p = price as Partial<KnownPrice> | null;
  if (!p || typeof p.value !== "number" || !Number.isFinite(p.value) || p.value <= 0 || p.value >= 100_000) return null;
  if (typeof p.unit !== "string" || !PRICE_UNIT_PATTERN.test(p.unit)) return null;
  const text = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined);
  const clean: KnownPrice = { value: round(p.value), unit: p.unit, at: text(p.at, 30) ?? "" };
  const where = text(p.where, 60);
  const what = text(p.what, 120);
  if (where) clean.where = where;
  if (where && typeof p.storeId === "string" && STORE_ID_PATTERN.test(p.storeId)) clean.storeId = p.storeId;
  if (what) clean.what = what;
  return clean;
}

/**
 * How an offer stands against what the household usually pays, in kronor per unit:
 * negative when the offer is cheaper. Null when there is no known price, or the two
 * cannot be compared: the offer says no price per unit, or says it in another unit.
 */
export function versusKnown(deal: Pick<Partial<Deal>, "comparePrice" | "offer" | "volume">, known: KnownPrice | null | undefined): number | null {
  if (!known) return null;
  const price = comparePriceOf(deal);
  return price && price.unit === known.unit ? round(price.value - known.value) : null;
}

/** An offer that is no cheaper than what the household usually pays: not worth showing as an offer. */
export function isDearer(deal: Pick<Partial<Deal>, "comparePrice" | "offer" | "volume">, known: KnownPrice | null | undefined): boolean {
  const diff = versusKnown(deal, known);
  return diff !== null && diff >= 0;
}

/**
 * What may be searched for in a store: a few words of letters and digits. Lower-cased and
 * with single spaces, so the same search by two people is the same address and is answered
 * from cache. Null for anything else.
 */
export function cleanQuery(raw: string): string | null {
  const q = raw.toLowerCase().replace(/\s+/g, " ").trim();
  return q.length >= 2 && q.length <= 40 && /^[\p{L}\d %&,.'-]+$/u.test(q) ? q : null;
}

/**
 * A store's own product search on the web, for the stores whose prices cannot be fetched
 * here: the address is opened in the person's own browser, where they read the price and
 * type it in. ICA's and Coop's shops answer a person; they do not answer Lappen. Null for
 * a store with no shop to search.
 */
export function storeSearchUrl(store: Pick<StoreRef, "id" | "chain">, query: string): string | null {
  const q = encodeURIComponent(query.trim());
  if (!q) return null;
  if (store.chain === "Coop") return `https://www.coop.se/handla/sok/?q=${q}`;
  const ica = /^ica-(\d+)$/.exec(store.id);
  return ica ? `https://handlaprivatkund.ica.se/stores/${ica[1]}/search?q=${q}` : null;
}
