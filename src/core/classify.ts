import type { DepartmentId } from "./departments";
import type { Match, Matcher } from "./match";
import { norm } from "./text";

export type PlacedBy = "manual" | "learned" | "register" | "none";

export interface Placement {
  cat: DepartmentId;
  by: PlacedBy;
  match: Match | null;
  /** True when the item ends up in Osorterat and the UI should ask for a department. */
  unsure: boolean;
}

/**
 * Where an item goes in the store. A department picked by hand wins, then what
 * this list has learned for the same text, then the register.
 */
export function place(
  item: { text: string; cat: DepartmentId | null },
  learned: Readonly<Record<string, DepartmentId>>,
  matcher: Matcher,
): Placement {
  const match = matcher.match(item.text);
  if (item.cat) return { cat: item.cat, by: "manual", match, unsure: item.cat === "okand" };
  const known = learned[norm(item.text)];
  if (known) return { cat: known, by: "learned", match, unsure: false };
  const product = match && matcher.product(match.key);
  if (product) return { cat: product.cat, by: "register", match, unsure: false };
  return { cat: "okand", by: "none", match: null, unsure: true };
}
