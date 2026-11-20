import type { DepartmentId } from "./departments";
import type { Priority } from "./text";

export interface Bought {
  /** Display name from the device that checked the item off. */
  by: string;
  /** ISO timestamp. */
  at: string;
}

/**
 * The exact product someone picked from the offers, kept with the item so the
 * one shopping can see which one was meant. A copy, not a link to the offer:
 * it stays when the offer has run out.
 */
export interface WantedProduct {
  chain: string;
  /** The store it was picked in, and its name: "ICA Kvantum Kungsholmen". Missing on items picked before stores could be chosen. */
  storeId?: string;
  store?: string;
  title: string;
  brand: string | null;
  volume: string | null;
  /** Product picture on the store's own image server. */
  image: string | null;
}

export interface Item {
  id: string;
  /** Saved exactly as written. */
  text: string;
  prio: Priority;
  /** Department chosen by hand. Null means: use learned data, then the register. */
  cat: DepartmentId | null;
  /** Pinned items stay on the list, unchecked, when bought items are cleared. */
  pinned: boolean;
  tagIds: string[];
  bought: Bought | null;
  /** Set when the item was added from an offer. Gone when the text is changed to something else. */
  product?: WantedProduct;
}

/**
 * Someone who has opened the list on one of their devices. There are no
 * accounts: a member is a device with the name its owner gave.
 */
export interface Member {
  name: string;
  /** ISO timestamps. */
  joinedAt: string;
  seenAt: string;
}

/** A dish or gathering ("Tacokväll", "Middag med vänner") that items belong to. */
export interface Tag {
  id: string;
  name: string;
  /** Free text, e.g. "lör 21/11". */
  when: string;
  /** Index into the tag colour styles. */
  style: number;
}

/** Colours a dish can have: chip background, text, and dot. */
export const TAG_STYLES = [
  { bg: "#E1EFF3", fg: "#1B5666", dot: "#2C8197" },
  { bg: "#FBE6EA", fg: "#882841", dot: "#C2456A" },
  { bg: "#EEF0DC", fg: "#4A5A16", dot: "#7A8F2A" },
  { bg: "#E3EEF9", fg: "#1F4E7A", dot: "#2F7FC1" },
  { bg: "#F4ECDF", fg: "#6B4A16", dot: "#A07A3C" },
] as const;

export const tagStyle = (tag: Pick<Tag, "style">) => TAG_STYLES[tag.style % TAG_STYLES.length];

export const PRIORITIES: Readonly<
  Record<Priority, { label: string; short: string }>
> = {
  1: { label: "Behövs nu", short: "Nu" },
  2: { label: "Normal", short: "Normal" },
  3: { label: "Kan vänta", short: "Sen" },
};

/** Supermarket chains Lappen knows about. */
export const CHAINS = ["Willys", "Willys Hemma", "Hemköp", "Lidl", "ICA", "Coop"] as const;
export type Chain = (typeof CHAINS)[number];

/**
 * A store whose offers a list follows. The list carries the name too, so "Mina butiker"
 * can be shown without asking the server, also without reception.
 */
export interface StoreRef {
  id: string;
  chain: string;
  name: string;
}

/**
 * Chains followed as a whole: one store's offers stand in for all of them. Within each of
 * these, stores differ by about one offer a week. Willys Hemma, the small Willys stores,
 * is its own entry: it runs other campaigns than the large ones, at other prices.
 * Lidl has the same offers in every store. ICA and Coop are not here: their stores set
 * their own offers, so those are picked store by store.
 */
export const CHAIN_STORES: readonly StoreRef[] = [
  { id: "willys", chain: "Willys", name: "Willys" },
  { id: "hemkop", chain: "Hemköp", name: "Hemköp" },
  { id: "willys-hemma", chain: "Willys Hemma", name: "Willys Hemma" },
  { id: "lidl", chain: "Lidl", name: "Lidl" },
];

/**
 * What a list follows before it has chosen: the two chains Lappen began with. The rest are
 * picked by those who shop there, so nobody's list fills with offers from a chain they never visit.
 */
export const DEFAULT_STORES: readonly StoreRef[] = CHAIN_STORES.filter((s) => s.id === "willys" || s.id === "hemkop");

/** How many stores a list can follow: more than this and the offers stop being readable. */
export const MAX_STORES = 5;

/** What a store id looks like: "willys", "ica-1004599". */
export const STORE_ID_PATTERN = /^[a-z0-9-]{1,40}$/;

/** A store as the store picker shows it. */
export interface StoreInfo extends StoreRef {
  address: string | null;
  city: string | null;
  /** Kilometres from where the person is, when they asked for stores nearby. */
  distanceKm?: number;
}

/**
 * What a household usually pays for something, per kilo, litre or piece ("Vårt pris").
 * Offers on the thing are measured against it: one that is no cheaper is not shown as an offer.
 */
export interface KnownPrice {
  value: number;
  /** "kg", "l", "st": the unit the price is per. */
  unit: string;
  /** ISO timestamp of when it was noted, since shelf prices drift. */
  at: string;
  /** Where that price is: "Willys", "ICA Kvantum Kungsholmen". */
  where?: string;
  /** That store's id, when it is one of the stores a list can follow: tells an offer in the same store from one elsewhere. */
  storeId?: string;
  /** Which product, when it was picked from a store's own search: "Naturell Kvarg 0,3%, Eldorado, 500g". */
  what?: string;
}

/**
 * Stores whose shelf prices can be looked up, by asking the store's own search: the
 * chains whose web shop answers one. The others' prices are typed in by hand: ICA's and
 * Coop's stores set their own prices, and Lidl sells nothing on the web.
 *
 * Unlike the weekly import, a lookup is made when a person asks, so it cannot keep to the
 * early-morning hours Willys' and Hemköp's robots.txt ask of crawlers, and Hemköp's
 * disallows search addresses. It is one request per search a person makes, answered from
 * cache for a day when someone has asked the same. Remove a chain here if the store asks.
 */
export const PRICE_SEARCH: Readonly<Record<string, Chain>> = { willys: "Willys", hemkop: "Hemköp" };

/** A product on a store's shelf, as the store's own search lists it. */
export interface ShelfProduct {
  storeId: string;
  title: string;
  brand: string | null;
  volume: string | null;
  /** What one costs, as shown to people: "13,90 kr". */
  price: string;
  /** Per kilo, litre or piece. */
  comparePrice: { value: number; unit: string };
  /** Product picture on the store's own image server. */
  image: string | null;
}

/** One offer from a store this week. */
export interface Deal {
  /** The store the offer is in: one of the list's stores. */
  storeId: string;
  chain: string;
  /** Register product the offer is for, or null if the title was not recognised. */
  productKey: string | null;
  title: string;
  brand: string | null;
  volume: string | null;
  /** As shown to people: "2 för 89 kr". */
  offer: string;
  /** Only for members of the chain's loyalty programme. */
  memberOnly: boolean;
  /** Last day of the offer, ISO date. */
  validTo: string;
  /** First day of the offer, ISO date. */
  validFrom?: string;
  /** Product picture on the store's own image server. */
  image?: string | null;
  /** The store's small print: "flera sorter, malet, gäller ej ekologiskt". */
  description?: string | null;
  /** Price per kilo or litre at the offer: "139,80 kr/kg". */
  comparePrice?: string | null;
  /** What it costs without the offer: "78,90 kr/st". */
  regularPrice?: string | null;
  /** "Spara 9 kr". */
  save?: string | null;
  /** "Max 3 köp". */
  limit?: string | null;
}
