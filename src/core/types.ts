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
 * Chains followed as a whole: one store's offers stand in for all of them. Willys' stores
 * differ by about one offer a week. Willys Hemma, the small Willys stores, is its own
 * entry: it runs other campaigns than the large ones, at other prices. Lidl has the same
 * offers in every store. ICA, Coop and Hemköp are not here: their stores have offers of
 * their own, so those are picked store by store.
 */
export const CHAIN_STORES: readonly StoreRef[] = [
  { id: "willys", chain: "Willys", name: "Willys" },
  { id: "willys-hemma", chain: "Willys Hemma", name: "Willys Hemma" },
  { id: "lidl", chain: "Lidl", name: "Lidl" },
];

/**
 * Hemköp was followed as a whole chain, under this id, until its stores turned out to
 * differ. Lists that chose it then still carry it; it has no offers any more, and the
 * store picker says to pick a store instead.
 */
export const RETIRED_STORE_IDS: readonly string[] = ["hemkop"];

/**
 * What a list follows before it has chosen: Willys, the same everywhere. The rest are
 * picked by those who shop there, so nobody's list fills with offers from a chain they never visit.
 */
export const DEFAULT_STORES: readonly StoreRef[] = CHAIN_STORES.filter((s) => s.id === "willys");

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
  /**
   * The list's other stores of the same chain that have this very offer. Not sent by the
   * server: filled in when the same offer in several stores is told once (`sameOfferOnce`).
   */
  alsoIn?: string[];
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
