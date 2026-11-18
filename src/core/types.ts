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
export const CHAINS = ["Willys", "Hemköp", "Lidl", "ICA", "Coop"] as const;
export type Chain = (typeof CHAINS)[number];

/** The chains deals are actually collected for today: the ones a list can pick from. */
export const DEAL_CHAINS: readonly Chain[] = ["Willys", "Hemköp", "ICA"];

/** One offer from a chain this week. */
export interface Deal {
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
