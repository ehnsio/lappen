import { place, type Placement } from "./classify";
import { DEPARTMENT_BY_ID, DEPARTMENTS, type Department, type DepartmentId } from "./departments";
import { fuzzyIncludes, sameThing, type Match, type Matcher } from "./match";
import { chainsOf, type ListState } from "./ops";
import { parseText, type Priority } from "./text";
import type { Deal, Item, Tag } from "./types";

/** What this device has chosen to look at. Never shared with others on the list. */
export interface Filters {
  onlyNow: boolean;
  /** Show only items for these dishes. */
  focus: string[];
  /** Dishes whose items are hidden. */
  hiddenTags: string[];
  /** Priorities whose open items are hidden. */
  hiddenPrios: Priority[];
  /** Show only items that are on offer in the list's chains. */
  onlyDeals: boolean;
}

export const NO_FILTERS: Filters = { onlyNow: false, onlyDeals: false, focus: [], hiddenTags: [], hiddenPrios: [] };

export interface ItemView {
  item: Item;
  placement: Placement;
  /** The item's dishes that still exist. */
  tags: Tag[];
  /** This week's offers on the item in the list's chains. */
  deals: Deal[];
}

export interface DealRow {
  deal: Deal;
  /** The product is already on the list, unbought. */
  inList: boolean;
  /** On the list, or something this list has bought before. */
  relevant: boolean;
  /** Where in the store it is; "okand" when the register does not know the product. */
  cat: DepartmentId;
}

export interface DealsView {
  /** Every offer in the list's chains. */
  all: DealRow[];
  /** Offers on what this list has on it or has bought before. */
  relevant: DealRow[];
  /** Every other offer in the list's chains. */
  others: DealRow[];
  /** Relevant offers that are not on the list yet: the number on the tab. */
  newCount: number;
}

export interface DepartmentView {
  department: Department;
  /** Open items by priority, then the bought ones in the order they were bought. */
  items: ItemView[];
  openCount: number;
}

export interface TagView {
  tag: Tag;
  total: number;
  bought: number;
  hidden: boolean;
  focused: boolean;
}

export interface ListView {
  departments: DepartmentView[];
  openCount: number;
  boughtCount: number;
  /** Open items regardless of filters. */
  allOpenCount: number;
  nowCount: number;
  /** Open items with an offer, regardless of filters. */
  dealCount: number;
  deals: DealsView;
  /** Open items per priority, regardless of filters. */
  prioCounts: Record<Priority, number>;
  tags: TagView[];
  /** How many dishes and priorities are hidden. */
  hiddenCount: number;
  /** What the list is narrowed to, e.g. "Tacokväll, behövs nu". Null when showing everything. */
  filterLabel: string | null;
  /** Ids of the open items currently shown: what "mark all" acts on. */
  shownOpenIds: string[];
}

export function buildView(
  state: ListState,
  filters: Filters,
  matcher: Matcher,
  allDeals: readonly Deal[] = [],
): ListView {
  const chains = chainsOf(state);
  const deals = allDeals.filter((d) => chains.includes(d.chain));
  // Offers are matched here, with this device's register, rather than trusting the key stored at import.
  const dealsByKey = new Map<string, { deal: Deal; match: Match }[]>();
  for (const deal of deals) {
    const match = matcher.match(deal.title);
    if (match) dealsByKey.set(match.key, [...(dealsByKey.get(match.key) ?? []), { deal, match }]);
  }
  const dealsForText = (text: string): Deal[] => {
    const match = matcher.match(text);
    if (!match) return [];
    return (dealsByKey.get(match.key) ?? []).filter((d) => sameThing(match, d.match)).map((d) => d.deal);
  };
  const dealsFor = (i: Item) => dealsForText(i.text);

  const tagById = new Map(state.tags.map((t) => [t.id, t]));
  // Filters can outlive the dishes they point at.
  const focus = filters.focus.filter((id) => tagById.has(id));
  const hiddenTags = new Set(filters.hiddenTags.filter((id) => tagById.has(id)));
  const liveTags = (i: Item) => i.tagIds.flatMap((id) => tagById.get(id) ?? []);

  const shown = (i: Item) => {
    // Bought items stay visible whatever their priority, so there is a record of the trip.
    if (!i.bought && filters.hiddenPrios.includes(i.prio)) return false;
    const tags = liveTags(i);
    if (tags.length > 0 && tags.every((t) => hiddenTags.has(t.id))) return false;
    if (filters.onlyNow && i.prio !== 1) return false;
    if (filters.onlyDeals && dealsFor(i).length === 0) return false;
    if (focus.length > 0 && !focus.some((id) => i.tagIds.includes(id))) return false;
    return true;
  };

  const views: ItemView[] = state.items
    .filter(shown)
    .map((item) => ({
      item,
      placement: place(item, state.learned, matcher),
      tags: liveTags(item),
      deals: dealsFor(item),
    }));

  const departments = DEPARTMENTS.map((department) => {
    const mine = views.filter((v) => v.placement.cat === department.id);
    const open = mine.filter((v) => !v.item.bought).sort((a, b) => a.item.prio - b.item.prio);
    const bought = mine
      .filter((v) => v.item.bought)
      .sort((a, b) => a.item.bought!.at.localeCompare(b.item.bought!.at));
    return { department, items: [...open, ...bought], openCount: open.length };
  }).filter((d) => d.items.length > 0);

  const allOpen = state.items.filter((i) => !i.bought);
  const shownOpen = views.filter((v) => !v.item.bought);
  const countPrio = (p: Priority) => allOpen.filter((i) => i.prio === p).length;

  const labelBits: string[] = [];
  if (focus.length > 0) labelBits.push(focus.map((id) => tagById.get(id)!.name).join(" + "));
  if (filters.onlyDeals) labelBits.push("kampanjvaror");
  if (filters.onlyNow) labelBits.push("behövs nu");

  const onList = new Set(allOpen.flatMap(dealsFor));
  const usuallyBought = new Set(Object.values(state.purchases).flatMap((p) => dealsForText(p.text)));
  const rows: DealRow[] = deals.map((deal) => {
    const product = matcher.product(matcher.match(deal.title)?.key ?? "");
    const inList = onList.has(deal);
    return { deal, inList, relevant: inList || usuallyBought.has(deal), cat: product?.cat ?? "okand" };
  });
  const relevant = rows.filter((r) => r.relevant);

  return {
    departments,
    openCount: shownOpen.length,
    boughtCount: views.length - shownOpen.length,
    allOpenCount: allOpen.length,
    nowCount: countPrio(1),
    dealCount: allOpen.filter((i) => dealsFor(i).length > 0).length,
    deals: {
      all: rows,
      relevant,
      others: rows.filter((r) => !r.relevant),
      newCount: relevant.filter((r) => !r.inList).length,
    },
    prioCounts: { 1: countPrio(1), 2: countPrio(2), 3: countPrio(3) },
    tags: state.tags.map((tag) => {
      const mine = state.items.filter((i) => i.tagIds.includes(tag.id));
      return {
        tag,
        total: mine.length,
        bought: mine.filter((i) => i.bought).length,
        hidden: hiddenTags.has(tag.id),
        focused: focus.includes(tag.id),
      };
    }),
    hiddenCount: hiddenTags.size + filters.hiddenPrios.length,
    filterLabel: labelBits.length > 0 ? labelBits.join(", ") : null,
    shownOpenIds: shownOpen.map((v) => v.item.id),
  };
}

/** Why an item sits in its department, for the item sheet. */
export function placementNote(p: Placement): string {
  if (p.by === "manual") return "Avdelning vald av er · Lappen kommer ihåg";
  if (p.by === "learned") return "Ni har valt den förut";
  if (!p.match) return "Hittade ingen vara i registret";
  if (p.match.how === "stavning") return `Gissat från ”${p.match.word}” (stavning?)`;
  return `Matchat på ”${p.match.word}”`;
}

export type AddPlan =
  /** Nothing to add. */
  | { kind: "empty" }
  /** The same text is already on the list, unbought: update it instead of adding a duplicate. */
  | { kind: "existing"; item: Item }
  /** Unknown text: ask where in the store it is before adding. */
  | { kind: "ask"; text: string; prio: Priority }
  | { kind: "add"; text: string; prio: Priority };

/**
 * Decides what typing a free text and pressing enter should do.
 * `tagId` is the dish the item is being added for, if any.
 */
export function planAdd(raw: string, state: ListState, matcher: Matcher, tagId?: string | null): AddPlan {
  const { text, prio } = parseText(raw);
  if (!text) return { kind: "empty" };
  const existing = state.items.find(
    (i) => !i.bought && i.text.toLowerCase() === text.toLowerCase(),
  );
  if (existing) {
    return {
      kind: "existing",
      item: {
        ...existing,
        prio: prio === 1 ? 1 : existing.prio,
        tagIds: tagId && !existing.tagIds.includes(tagId) ? [...existing.tagIds, tagId] : existing.tagIds,
      },
    };
  }
  const placed = place({ text, cat: null }, state.learned, matcher);
  return placed.unsure ? { kind: "ask", text, prio } : { kind: "add", text, prio };
}

export interface Suggestion {
  text: string;
  count: number;
  inList: boolean;
}

/** "Brukar köpa": what this list has bought most, filtered by what is being typed. */
export function suggestions(state: ListState, query: string, limit = 18): Suggestion[] {
  const q = parseText(query).text.toLowerCase();
  const open = new Set(state.items.filter((i) => !i.bought).map((i) => i.text.toLowerCase()));
  return Object.values(state.purchases)
    .filter((p) => !q || p.text.toLowerCase().includes(q))
    .sort((a, b) => b.count - a.count || b.last.localeCompare(a.last))
    .slice(0, limit)
    .map((p) => ({ text: p.text, count: p.count, inList: open.has(p.text.toLowerCase()) }));
}

/** What the offer explorer is showing: offers for this list, everything, or one department. */
export type DealScope = "for-you" | "all" | DepartmentId;

export interface DealGroup {
  /** Null for the "for you" group, which mixes departments. */
  department: Department | null;
  rows: DealRow[];
}

export interface DealExplorer {
  groups: DealGroup[];
  /** How many offers each choice would show, for the chips. Departments without offers are left out. */
  counts: { scope: DealScope; label: string; count: number }[];
  total: number;
}

/** Offers the register cannot place are "other", not "unsorted": nobody needs to sort them. */
const dealDepartmentName = (id: DepartmentId) => (id === "okand" ? "Övrigt" : DEPARTMENT_BY_ID[id].name);

/**
 * Narrows and groups offers for browsing. A search looks through every offer,
 * whatever scope is chosen: someone typing "kaffe" wants all the coffee.
 */
export function exploreDeals(rows: readonly DealRow[], scope: DealScope, query: string): DealExplorer {
  const q = query.trim();
  const found = q
    ? rows.filter((r) => fuzzyIncludes(q, `${r.deal.title} ${r.deal.brand ?? ""} ${r.deal.chain}`))
    : rows;
  const byTitle = (a: DealRow, b: DealRow) =>
    a.deal.title.localeCompare(b.deal.title, "sv") || a.deal.chain.localeCompare(b.deal.chain, "sv");
  const inDepartment = (id: DepartmentId) => found.filter((r) => r.cat === id).sort(byTitle);
  const group = (id: DepartmentId): DealGroup => ({
    department: { ...DEPARTMENT_BY_ID[id], name: dealDepartmentName(id) },
    rows: inDepartment(id),
  });

  const forYou = found.filter((r) => r.relevant).sort(byTitle);
  const effective: DealScope = q && scope === "for-you" ? "all" : scope;
  const groups =
    effective === "for-you"
      ? [{ department: null, rows: forYou }]
      : effective === "all"
        ? DEPARTMENTS.map((d) => group(d.id))
        : [group(effective)];

  return {
    groups: groups.filter((g) => g.rows.length > 0),
    counts: [
      { scope: "for-you" as DealScope, label: "För er", count: forYou.length },
      { scope: "all" as DealScope, label: "Alla", count: found.length },
      ...DEPARTMENTS.map((d) => ({
        scope: d.id as DealScope,
        label: dealDepartmentName(d.id),
        count: found.filter((r) => r.cat === d.id).length,
      })).filter((c) => c.count > 0),
    ],
    total: found.length,
  };
}
