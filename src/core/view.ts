import { place, type Placement } from "./classify";
import { DEPARTMENT_BY_ID, DEPARTMENTS, type Department, type DepartmentId } from "./departments";
import { fuzzyIncludes, sameKind, sameThing, type Match, type Matcher } from "./match";
import { storesOf, type ListState } from "./ops";
import { parseText, type Priority } from "./text";
import type { Deal, Item, Tag } from "./types";
import { nextWeek, splitWeeks, stockholmDate } from "./weeks";

/** What this device has chosen to look at. Never shared with others on the list. */
/**
 * `onlyNow`, `onlyDeals` and `focus` are the chips: with none chosen the whole
 * list shows, and each one chosen adds its items. The hidden ones always take away.
 */
export interface Filters {
  onlyNow: boolean;
  /** Show items for these dishes. */
  focus: string[];
  /** Dishes whose items are hidden. */
  hiddenTags: string[];
  /** Priorities whose open items are hidden. */
  hiddenPrios: Priority[];
  /** Show only items that are on offer in the list's stores. */
  onlyDeals: boolean;
}

export const NO_FILTERS: Filters = { onlyNow: false, onlyDeals: false, focus: [], hiddenTags: [], hiddenPrios: [] };

export interface ItemView {
  item: Item;
  placement: Placement;
  /** The item's dishes that still exist. */
  tags: Tag[];
  /** Offers on the item running now in the list's stores. */
  deals: Deal[];
  /** Offers on the item that start next week (see `weekOf`). */
  nextDeals: Deal[];
  /**
   * The offer the item's product was picked from, while it is still running or about to
   * start in one of the list's stores. Null once it is over, and for items typed by hand.
   */
  pickedDeal: Deal | null;
}

export interface DealRow {
  deal: Deal;
  /** The offer starts next week. */
  next: boolean;
  /** This very product is on the list, unbought: an item with the offer's own title. */
  inList: boolean;
  /** Unbought items on the list that the offer is about: "Hel kyckling" for an offer on chicken legs. */
  related: string[];
  /** About something on the list, or something this list has added before. */
  relevant: boolean;
  /** Where in the store it is; "okand" when the register does not know the product. */
  cat: DepartmentId;
}

/** Offers that concern one thing: an item on the list, or what the list usually has. */
export interface ForYouGroup {
  title: string;
  /** Best first. */
  rows: DealRow[];
  /** How many of them to show before "show all": with several stores one item can have a dozen offers. */
  limit: number;
}

/** How many offers an item shows at first, and how many "Ni brukar köpa" does. */
export const ITEM_OFFERS_SHOWN = 3;
export const USUAL_OFFERS_SHOWN = 8;
/** How many times a thing must have been added before its offers count as "Ni brukar köpa". */
export const USUAL_MIN_ADDED = 2;

/** What something costs per kilo, litre or piece, read from "163,40–166,67 kr/kg". The lower end of a range. */
export function comparePriceOf(deal: Pick<Deal, "comparePrice">): { value: number; unit: string } | null {
  const m = /(\d[\d\s\u00a0]*(?:,\d+)?)(?:\s*–\s*[\d\s\u00a0,]+)?\s*kr\s*\/\s*(\p{L}+)/u.exec(deal.comparePrice ?? "");
  if (!m) return null;
  const value = Number(m[1].replace(/[\s\u00a0]/g, "").replace(",", "."));
  const unit = m[2].toLowerCase();
  if (!Number.isFinite(value) || value <= 0) return null;
  // The stores write a litre three ways.
  return { value, unit: unit === "liter" || unit === "lit" ? "l" : unit };
}

/**
 * Offers on one thing, best first: the one the item was picked from, then those on the
 * very kind that was written (`spotOn`: rye bread before other bread, for "rågbröd"), then
 * the lowest price per kilo or litre among those that say one in the unit most of them use,
 * then the rest.
 * Ties, and offers that say no such price, go by the order the stores were chosen in: the
 * household's first store first. A price for members is ranked like any other.
 */
export function rankDeals(
  deals: readonly Deal[],
  storeOrder: readonly string[],
  picked: Deal | null = null,
  spotOn: ReadonlySet<Deal> | null = null,
): Deal[] {
  const prices = new Map(deals.map((d) => [d, comparePriceOf(d)]));
  const units = new Map<string, number>();
  for (const p of prices.values()) if (p) units.set(p.unit, (units.get(p.unit) ?? 0) + 1);
  const unit = [...units].sort((a, b) => b[1] - a[1])[0]?.[0];
  const price = (d: Deal) => {
    const p = prices.get(d);
    return p && p.unit === unit ? p.value : Infinity;
  };
  const store = (d: Deal) => {
    const i = storeOrder.indexOf(d.storeId);
    return i < 0 ? storeOrder.length : i;
  };
  return [...deals].sort(
    (a, b) =>
      Number(b === picked) - Number(a === picked) ||
      (spotOn ? Number(spotOn.has(b)) - Number(spotOn.has(a)) : 0) ||
      price(a) - price(b) ||
      store(a) - store(b) ||
      a.title.localeCompare(b.title, "sv"),
  );
}

/**
 * The same offer in several stores of one chain, told once. A list that follows three
 * Hemköp stores would otherwise read the chain's offers three times over. The offer is kept
 * in the store chosen first, and says which of the others have it too.
 */
export function sameOfferOnce(deals: readonly Deal[], storeOrder: readonly string[]): Deal[] {
  const at = (d: Deal) => {
    const i = storeOrder.indexOf(d.storeId);
    return i < 0 ? storeOrder.length : i;
  };
  const stores = new Map<string, Deal[]>();
  for (const d of deals) {
    const key = [d.chain, d.title, d.brand, d.volume, d.offer, d.memberOnly, d.validFrom, d.validTo, d.comparePrice, d.limit]
      .map((v) => v ?? "")
      .join("|");
    stores.set(key, [...(stores.get(key) ?? []), d]);
  }
  return [...stores.values()].map((same) => {
    const [first, ...rest] = [...same].sort((a, b) => at(a) - at(b));
    const alsoIn = [...new Set(rest.map((d) => d.storeId))].filter((id) => id !== first.storeId);
    return alsoIn.length > 0 ? { ...first, alsoIn } : first;
  });
}

export interface DealsView {
  /** Every offer in the list's stores. */
  all: DealRow[];
  /** Offers per item on the list, then offers on what the list usually has. */
  forYou: ForYouGroup[];
  /** Offers on what this list has on it or has bought before. */
  relevant: DealRow[];
  /** Every other offer in the list's stores. */
  others: DealRow[];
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
  /**
   * The numbers on the chips: how many open items each chip gives when chosen. They do not
   * count what the filter sheet has hidden, since choosing the chip would not show those.
   */
  allOpenCount: number;
  nowCount: number;
  /** Open items with an offer running now. */
  dealCount: number;
  /** Offers running now. */
  deals: DealsView;
  /** Offers that start next week. */
  nextDeals: DealsView;
  /** Next week's first day. */
  nextWeekFrom: string;
  /** Open items per priority, regardless of filters. */
  prioCounts: Record<Priority, number>;
  tags: TagView[];
  /** How many dishes and priorities are hidden. */
  hiddenCount: number;
  /** What the list is narrowed to, e.g. "behövs nu + Tacokväll". Null when showing everything. */
  filterLabel: string | null;
  /** Ids of the open items currently shown: what "mark all" acts on. */
  shownOpenIds: string[];
}

export function buildView(
  state: ListState,
  filters: Filters,
  matcher: Matcher,
  allDeals: readonly Deal[] = [],
  today: string = stockholmDate(),
): ListView {
  const storeOrder = storesOf(state).map((s) => s.id);
  const stores = new Set(storeOrder);
  const weeks = splitWeeks(allDeals.filter((d) => stores.has(d.storeId)), today);

  const tagById = new Map(state.tags.map((t) => [t.id, t]));
  // Filters can outlive the dishes they point at.
  const focus = filters.focus.filter((id) => tagById.has(id));
  const hiddenTags = new Set(filters.hiddenTags.filter((id) => tagById.has(id)));
  const liveTags = (i: Item) => i.tagIds.flatMap((id) => tagById.get(id) ?? []);
  const allOpen = state.items.filter((i) => !i.bought);
  const openTexts = new Set(allOpen.map((i) => i.text.toLowerCase()));
  // The items in the order the list shows them: what is needed now first, then by department.
  const departmentOrder = new Map(DEPARTMENTS.map((d, i) => [d.id, i]));
  const asListed = allOpen
    .map((item, i) => ({ item, i, at: departmentOrder.get(place(item, state.learned, matcher).cat) ?? 0 }))
    .sort((a, b) => Number(b.item.prio === 1) - Number(a.item.prio === 1) || a.at - b.at || a.i - b.i)
    .map((x) => x.item);

  /** One week's offers, matched to the list: the same for now as for next week. */
  const offerWeek = (weekDeals: readonly Deal[], next: boolean) => {
    const deals = sameOfferOnce(weekDeals, storeOrder);
    // Offers are matched here, with this device's register, rather than trusting the key stored at import.
    const dealsByKey = new Map<string, { deal: Deal; match: Match }[]>();
    for (const deal of deals) {
      const match = matcher.match(deal.title);
      // Stores do not misspell what they sell: a title that only matches as a typo of something
      // ("Lindor" for bindor, "Julkorv" for julkort) is another thing, and is no offer on it.
      // What people write is still read with its typos forgiven.
      if (match && match.how !== "stavning") dealsByKey.set(match.key, [...(dealsByKey.get(match.key) ?? []), { deal, match }]);
    }
    const dealsForText = (text: string): Deal[] => {
      const match = matcher.match(text);
      if (!match) return [];
      return (dealsByKey.get(match.key) ?? []).filter((d) => sameThing(match, d.match)).map((d) => d.deal);
    };
    // The offer an item was picked from comes first, so the row shows that one and not a neighbour's.
    const pickedDeal = (i: Item): Deal | null => {
      const p = i.product;
      if (!p) return null;
      // In the very store it was picked in; items picked before stores could be chosen only know the chain.
      const there = (d: Deal) => (p.storeId ? d.storeId === p.storeId || !!d.alsoIn?.includes(p.storeId) : d.chain === p.chain);
      return deals.find((d) => there(d) && d.title === p.title && d.brand === p.brand) ?? null;
    };
    const dealsFor = (i: Item) => {
      const found = dealsForText(i.text);
      const picked = pickedDeal(i);
      // Offers on the very kind that was written go before offers on its relatives.
      const wanted = matcher.match(i.text);
      const spotOn = new Set(found.filter((d) => sameKind(wanted, matcher.match(d.title))));
      return rankDeals(picked && !found.includes(picked) ? [picked, ...found] : found, storeOrder, picked, spotOn);
    };

    const relatedTo = new Map<Deal, string[]>();
    for (const item of allOpen) {
      for (const deal of dealsFor(item)) relatedTo.set(deal, [...(relatedTo.get(deal) ?? []), item.text]);
    }
    // How often the list has added the thing each offer is on: what "Ni brukar köpa" is ordered by.
    // Once is not a habit: something added a single time, for one recipe, should not keep coming back.
    const addedTimes = new Map<Deal, number>();
    for (const p of Object.values(state.purchases)) {
      if (p.count < USUAL_MIN_ADDED) continue;
      for (const deal of dealsForText(p.text)) addedTimes.set(deal, Math.max(addedTimes.get(deal) ?? 0, p.count));
    }
    const usuallyBought = new Set(addedTimes.keys());
    const rowOf = new Map<Deal, DealRow>();
    const rows: DealRow[] = deals.map((deal) => {
      const product = matcher.product(matcher.match(deal.title)?.key ?? "");
      const related = relatedTo.get(deal) ?? [];
      const row: DealRow = {
        deal,
        next,
        inList: openTexts.has(deal.title.toLowerCase()),
        related,
        relevant: related.length > 0 || usuallyBought.has(deal),
        cat: product?.cat ?? "okand",
      };
      rowOf.set(deal, row);
      return row;
    });
    const relevant = rows.filter((r) => r.relevant);
    const usual = relevant
      .filter((r) => r.related.length === 0)
      .sort(
        (a, b) =>
          (addedTimes.get(b.deal) ?? 0) - (addedTimes.get(a.deal) ?? 0) ||
          a.deal.title.localeCompare(b.deal.title, "sv") ||
          storeOrder.indexOf(a.deal.storeId) - storeOrder.indexOf(b.deal.storeId),
      );
    const forYou: ForYouGroup[] = [
      ...asListed.map((item) => ({ title: item.text, rows: dealsFor(item).map((d) => rowOf.get(d)!), limit: ITEM_OFFERS_SHOWN })),
      { title: "Ni brukar köpa", rows: usual, limit: USUAL_OFFERS_SHOWN },
    ].filter((g) => g.rows.length > 0);
    const view: DealsView = { all: rows, forYou, relevant, others: rows.filter((r) => !r.relevant) };
    return { dealsFor, pickedDeal, view };
  };
  const now = offerWeek(weeks.now, false);
  const next = offerWeek(weeks.next, true);

  /** Taken away by the filter sheet: a hidden priority, or belonging only to hidden dishes. */
  const hiddenAway = (i: Item) => {
    // Bought items stay visible whatever their priority, so there is a record of the trip.
    if (!i.bought && filters.hiddenPrios.includes(i.prio)) return true;
    const tags = liveTags(i);
    return tags.length > 0 && tags.every((t) => hiddenTags.has(t.id));
  };
  const shown = (i: Item) => {
    if (hiddenAway(i)) return false;
    // The chips add up: choosing "Kampanj" and a dish shows what is on offer and what the dish needs.
    if (!filters.onlyNow && !filters.onlyDeals && focus.length === 0) return true;
    return (
      (filters.onlyNow && i.prio === 1) ||
      (filters.onlyDeals && now.dealsFor(i).length > 0) ||
      focus.some((id) => i.tagIds.includes(id))
    );
  };

  const views: ItemView[] = state.items
    .filter(shown)
    .map((item) => ({
      item,
      placement: place(item, state.learned, matcher),
      tags: liveTags(item),
      deals: now.dealsFor(item),
      nextDeals: next.dealsFor(item),
      pickedDeal: now.pickedDeal(item) ?? next.pickedDeal(item),
    }));

  const departments = DEPARTMENTS.map((department) => {
    const mine = views.filter((v) => v.placement.cat === department.id);
    const open = mine.filter((v) => !v.item.bought).sort((a, b) => a.item.prio - b.item.prio);
    const bought = mine
      .filter((v) => v.item.bought)
      .sort((a, b) => a.item.bought!.at.localeCompare(b.item.bought!.at));
    return { department, items: [...open, ...bought], openCount: open.length };
  }).filter((d) => d.items.length > 0);

  // What the chips can show: a chip's number is how many items choosing it gives.
  const withinReach = allOpen.filter((i) => !hiddenAway(i));
  const shownOpen = views.filter((v) => !v.item.bought);
  const countPrio = (p: Priority) => allOpen.filter((i) => i.prio === p).length;

  const labelBits: string[] = [];
  if (filters.onlyNow) labelBits.push("behövs nu");
  if (filters.onlyDeals) labelBits.push("kampanjvaror");
  labelBits.push(...focus.map((id) => tagById.get(id)!.name));

  return {
    departments,
    openCount: shownOpen.length,
    boughtCount: views.length - shownOpen.length,
    allOpenCount: withinReach.length,
    nowCount: withinReach.filter((i) => i.prio === 1).length,
    dealCount: withinReach.filter((i) => now.dealsFor(i).length > 0).length,
    deals: now.view,
    nextDeals: next.view,
    nextWeekFrom: nextWeek(today).from,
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
    filterLabel: labelBits.length > 0 ? labelBits.join(" + ") : null,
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
  title: string;
  /** The department's colour; absent for groups that are not a department. */
  dot?: string;
  rows: DealRow[];
  /** Show this many before "show all". Absent where every row is shown. */
  limit?: number;
}

export interface DealExplorer {
  groups: DealGroup[];
  /** How many offers each choice would show, for the chips. Departments without offers are left out. */
  counts: { scope: DealScope; label: string; count: number }[];
  total: number;
}

/** Offers the register cannot place are "other", not "unsorted": nobody needs to sort them. */
const dealDepartmentName = (id: DepartmentId) => (id === "okand" ? "Övrigt" : DEPARTMENT_BY_ID[id].name);

/** Offers running now before next week's, which a search over both weeks mixes; then by title. */
const byTitle = (a: DealRow, b: DealRow) =>
  Number(a.next) - Number(b.next) ||
  a.deal.title.localeCompare(b.deal.title, "sv") ||
  a.deal.chain.localeCompare(b.deal.chain, "sv");

/**
 * Narrows and groups offers for browsing. A search looks through every offer,
 * whatever scope is chosen: someone typing "kaffe" wants all the coffee.
 * `forYou` is null where there is no list to relate the offers to.
 */
export function exploreDeals(
  rows: readonly DealRow[],
  scope: DealScope,
  query: string,
  forYou: readonly ForYouGroup[] | null,
): DealExplorer {
  const q = query.trim();
  const found = q
    ? rows.filter((r) => fuzzyIncludes(q, `${r.deal.title} ${r.deal.brand ?? ""} ${r.deal.chain}`))
    : rows;
  const group = (id: DepartmentId): DealGroup => ({
    title: dealDepartmentName(id),
    dot: DEPARTMENT_BY_ID[id].dot,
    rows: found.filter((r) => r.cat === id).sort(byTitle),
  });

  const effective: DealScope = scope === "for-you" && (q || !forYou) ? "all" : scope;
  const groups: DealGroup[] =
    effective === "for-you"
      ? // These come ranked, best first, and say how many to show at once.
        (forYou ?? []).map((g) => ({ title: g.title, rows: [...g.rows], limit: g.limit }))
      : effective === "all"
        ? DEPARTMENTS.map((d) => group(d.id))
        : [group(effective)];

  return {
    groups: groups.filter((g) => g.rows.length > 0),
    counts: [
      ...(forYou
        ? [{ scope: "for-you" as DealScope, label: "För er", count: new Set(forYou.flatMap((g) => g.rows)).size }]
        : []),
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

/**
 * Offers when there is no list to relate them to: the generic offers page.
 * Nothing is "for you" and nothing is on a list. `next`: the offers start next week.
 */
export function genericDealRows(
  deals: readonly Deal[],
  storeIds: readonly string[],
  matcher: Matcher,
  next = false,
): DealRow[] {
  return sameOfferOnce(deals.filter((d) => storeIds.includes(d.storeId)), storeIds).map((deal) => ({
      deal,
      next,
      inList: false,
      related: [],
      relevant: false,
      cat: matcher.product(matcher.match(deal.title)?.key ?? "")?.cat ?? "okand",
    }));
}
