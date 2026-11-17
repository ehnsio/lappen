import type { DepartmentId } from "./departments";
import type { Priority } from "./text";

export interface Bought {
  /** Display name from the device that checked the item off. */
  by: string;
  /** ISO timestamp. */
  at: string;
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

/** Supermarket chains that deals are collected for. */
export const CHAINS = ["Willys", "Hemköp", "Lidl", "ICA", "Coop"] as const;
export type Chain = (typeof CHAINS)[number];
