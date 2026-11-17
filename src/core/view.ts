import { place, type Placement } from "./classify";
import { DEPARTMENTS, type Department } from "./departments";
import type { Matcher } from "./match";
import type { ListState } from "./ops";
import { parseText, type Priority } from "./text";
import type { Item, Tag } from "./types";

/** What this device has chosen to look at. Never shared with others on the list. */
export interface Filters {
  onlyNow: boolean;
  /** Show only items for these dishes. */
  focus: string[];
  /** Dishes whose items are hidden. */
  hiddenTags: string[];
  /** Priorities whose open items are hidden. */
  hiddenPrios: Priority[];
}

export const NO_FILTERS: Filters = { onlyNow: false, focus: [], hiddenTags: [], hiddenPrios: [] };

export interface ItemView {
  item: Item;
  placement: Placement;
  /** The item's dishes that still exist. */
  tags: Tag[];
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

export function buildView(state: ListState, filters: Filters, matcher: Matcher): ListView {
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
    if (focus.length > 0 && !focus.some((id) => i.tagIds.includes(id))) return false;
    return true;
  };

  const views: ItemView[] = state.items
    .filter(shown)
    .map((item) => ({ item, placement: place(item, state.learned, matcher), tags: liveTags(item) }));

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
  if (filters.onlyNow) labelBits.push("behövs nu");

  return {
    departments,
    openCount: shownOpen.length,
    boughtCount: views.length - shownOpen.length,
    allOpenCount: allOpen.length,
    nowCount: countPrio(1),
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
