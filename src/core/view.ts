import { place, type Placement } from "./classify";
import { DEPARTMENT_BY_ID, DEPARTMENTS, type Department, type DepartmentId } from "./departments";
import { fuzzyIncludes, sameThing, type Match, type Matcher } from "./match";
import { storesOf, type ListState } from "./ops";
import { comparePriceOf, isDearer, versusKnown } from "./price";
import { norm, parseText, type Priority } from "./text";
import type { Deal, Item, KnownPrice, Tag } from "./types";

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
  /**
   * This week's offers on the item in the list's stores, best first. Where the household has
   * said what it usually pays, only those that are cheaper, and those that cannot be compared.
   */
  deals: Deal[];
  /** Offers on the item that are no cheaper than what the household usually pays: folded away. */
  dearer: Deal[];
  /** What the household usually pays for the item, if it has said. */
  price: KnownPrice | null;
  /**
   * The household's own price is the best there is for the item this week: no offer on it
   * is cheaper. Then the row says that price, and where it is, instead of an offer.
   */
  holds: boolean;
  /**
   * The offer the item's product was picked from, while it is still running in
   * one of the list's stores. Null once it is over, and for items typed by hand.
   */
  pickedDeal: Deal | null;
}

export interface DealRow {
  deal: Deal;
  /** This very product is on the list, unbought: an item with the offer's own title. */
  inList: boolean;
  /** Unbought items on the list that the offer is about: "Hel kyckling" for an offer on chicken legs. */
  related: string[];
  /** About something on the list, or something this list has added before. */
  relevant: boolean;
  /** Where in the store it is; "okand" when the register does not know the product. */
  cat: DepartmentId;
  /**
   * How the offer stands against what this list usually pays for the thing, in kronor per
   * kilo, litre or piece: negative when the offer is cheaper. Null when the list has noted
   * no price for it, or the two cannot be compared.
   */
  versus: number | null;
}

/** Offers that concern one thing: an item on the list, or what the list usually has. */
export interface ForYouGroup {
  title: string;
  /** Best first. Without those that are no cheaper than what the household usually pays. */
  rows: DealRow[];
  /** Offers that are no cheaper than what the household usually pays for the item: shown only when asked for. */
  dearer: DealRow[];
  /** What the household usually pays for the item: what the dearer ones were measured against. */
  price: KnownPrice | null;
  /** How many of them to show before "show all": with several stores one item can have a dozen offers. */
  limit: number;
}

/** How many offers an item shows at first, and how many "Ni brukar köpa" does. */
export const ITEM_OFFERS_SHOWN = 3;
export const USUAL_OFFERS_SHOWN = 8;

/**
 * Offers on one thing, best first: the one the item was picked from, then the lowest price
 * per kilo or litre among those that have one in the unit most of them use, then the rest.
 * Ties, and offers that say no such price, go by the order the stores were chosen in: the
 * household's first store first. A price for members is ranked like any other.
 */
export function rankDeals(deals: readonly Deal[], storeOrder: readonly string[], picked: Deal | null = null): Deal[] {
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
      price(a) - price(b) ||
      store(a) - store(b) ||
      a.title.localeCompare(b.title, "sv"),
  );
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
  /** Offers on things the list usually has but does not have right now: the number on the tab. */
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
  /**
   * The numbers on the chips: how many open items each chip gives when chosen. They do not
   * count what the filter sheet has hidden, since choosing the chip would not show those.
   */
  allOpenCount: number;
  nowCount: number;
  /** Open items with an offer. */
  dealCount: number;
  deals: DealsView;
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
): ListView {
  const storeOrder = storesOf(state).map((s) => s.id);
  const stores = new Set(storeOrder);
  const deals = allDeals.filter((d) => stores.has(d.storeId));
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
  // The offer an item was picked from comes first, so the row shows that one and not a neighbour's.
  const pickedDeal = (i: Item): Deal | null => {
    const p = i.product;
    if (!p) return null;
    // In the very store it was picked in; items picked before stores could be chosen only know the chain.
    const there = (d: Deal) => (p.storeId ? d.storeId === p.storeId : d.chain === p.chain);
    return deals.find((d) => there(d) && d.title === p.title && d.brand === p.brand) ?? null;
  };
  const priceFor = (text: string): KnownPrice | null => state.prices?.[norm(text)] ?? null;
  /** Every offer on an item, best first, and which of them are worth showing against what the household usually pays. */
  const offers = new Map<string, { all: Deal[]; shown: Deal[]; dearer: Deal[]; price: KnownPrice | null }>();
  const offersFor = (i: Item) => {
    const known = offers.get(i.id);
    if (known) return known;
    const found = dealsForText(i.text);
    const picked = pickedDeal(i);
    const all = rankDeals(picked && !found.includes(picked) ? [picked, ...found] : found, storeOrder, picked);
    const price = priceFor(i.text);
    const dearer = all.filter((d) => isDearer(d, price));
    const next = { all, shown: dearer.length > 0 ? all.filter((d) => !dearer.includes(d)) : all, dearer, price };
    offers.set(i.id, next);
    return next;
  };
  const dealsFor = (i: Item) => offersFor(i).shown;

  const tagById = new Map(state.tags.map((t) => [t.id, t]));
  // Filters can outlive the dishes they point at.
  const focus = filters.focus.filter((id) => tagById.has(id));
  const hiddenTags = new Set(filters.hiddenTags.filter((id) => tagById.has(id)));
  const liveTags = (i: Item) => i.tagIds.flatMap((id) => tagById.get(id) ?? []);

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
      (filters.onlyDeals && dealsFor(i).length > 0) ||
      focus.some((id) => i.tagIds.includes(id))
    );
  };

  const views: ItemView[] = state.items
    .filter(shown)
    .map((item) => ({
      item,
      placement: place(item, state.learned, matcher),
      tags: liveTags(item),
      deals: dealsFor(item),
      dearer: offersFor(item).dearer,
      price: offersFor(item).price,
      holds: !!offersFor(item).price && !offersFor(item).shown.some((d) => (versusKnown(d, offersFor(item).price) ?? 0) < 0),
      pickedDeal: pickedDeal(item),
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
  // What the chips can show: a chip's number is how many items choosing it gives.
  const withinReach = allOpen.filter((i) => !hiddenAway(i));
  const shownOpen = views.filter((v) => !v.item.bought);
  const countPrio = (p: Priority) => allOpen.filter((i) => i.prio === p).length;

  const labelBits: string[] = [];
  if (filters.onlyNow) labelBits.push("behövs nu");
  if (filters.onlyDeals) labelBits.push("kampanjvaror");
  labelBits.push(...focus.map((id) => tagById.get(id)!.name));

  const relatedTo = new Map<Deal, string[]>();
  // What the list usually pays for the thing an offer is on: the price of the first item it concerns.
  const knownFor = new Map<Deal, KnownPrice>();
  for (const item of allOpen) {
    const { all, price } = offersFor(item);
    for (const deal of all) {
      relatedTo.set(deal, [...(relatedTo.get(deal) ?? []), item.text]);
      if (price && !knownFor.has(deal)) knownFor.set(deal, price);
    }
  }
  const openTexts = new Set(allOpen.map((i) => i.text.toLowerCase()));
  // How often the list has added the thing each offer is on: what "Ni brukar köpa" is ordered by.
  const addedTimes = new Map<Deal, number>();
  for (const p of Object.values(state.purchases)) {
    const price = priceFor(p.text);
    for (const deal of dealsForText(p.text)) {
      addedTimes.set(deal, Math.max(addedTimes.get(deal) ?? 0, p.count));
      if (price && !knownFor.has(deal)) knownFor.set(deal, price);
    }
  }
  const usuallyBought = new Set(addedTimes.keys());
  const rowOf = new Map<Deal, DealRow>();
  const rows: DealRow[] = deals.map((deal) => {
    const product = matcher.product(matcher.match(deal.title)?.key ?? "");
    const related = relatedTo.get(deal) ?? [];
    const row: DealRow = {
      deal,
      inList: openTexts.has(deal.title.toLowerCase()),
      related,
      relevant: related.length > 0 || usuallyBought.has(deal),
      cat: product?.cat ?? "okand",
      versus: versusKnown(deal, knownFor.get(deal)),
    };
    rowOf.set(deal, row);
    return row;
  });
  const relevant = rows.filter((r) => r.relevant);
  const usual = relevant
    // Not what is on the list already, and not what costs no less than the household usually pays.
    .filter((r) => r.related.length === 0 && !(r.versus !== null && r.versus >= 0))
    .sort(
      (a, b) =>
        (addedTimes.get(b.deal) ?? 0) - (addedTimes.get(a.deal) ?? 0) ||
        a.deal.title.localeCompare(b.deal.title, "sv") ||
        storeOrder.indexOf(a.deal.storeId) - storeOrder.indexOf(b.deal.storeId),
    );
  // The items in the order the list shows them: what is needed now first, then by department.
  const departmentOrder = new Map(DEPARTMENTS.map((d, i) => [d.id, i]));
  const asListed = allOpen
    .map((item, i) => ({ item, i, at: departmentOrder.get(place(item, state.learned, matcher).cat) ?? 0 }))
    .sort((a, b) => Number(b.item.prio === 1) - Number(a.item.prio === 1) || a.at - b.at || a.i - b.i)
    .map((x) => x.item);
  const forYou: ForYouGroup[] = [
    ...asListed.map((item) => ({
      title: item.text,
      rows: offersFor(item).shown.map((d) => rowOf.get(d)!),
      dearer: offersFor(item).dearer.map((d) => rowOf.get(d)!),
      price: offersFor(item).price,
      limit: ITEM_OFFERS_SHOWN,
    })),
    { title: "Ni brukar köpa", rows: usual, dearer: [], price: null, limit: USUAL_OFFERS_SHOWN },
  ].filter((g) => g.rows.length > 0 || g.dearer.length > 0);

  return {
    departments,
    openCount: shownOpen.length,
    boughtCount: views.length - shownOpen.length,
    allOpenCount: withinReach.length,
    nowCount: withinReach.filter((i) => i.prio === 1).length,
    dealCount: withinReach.filter((i) => dealsFor(i).length > 0).length,
    deals: {
      all: rows,
      forYou,
      relevant,
      others: rows.filter((r) => !r.relevant),
      newCount: usual.length,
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
  /** Offers that are no cheaper than what the household usually pays: shown only when asked for. */
  dearer?: DealRow[];
  /** What the household usually pays for the thing the group is about. */
  price?: KnownPrice | null;
}

export interface DealExplorer {
  groups: DealGroup[];
  /** How many offers each choice would show, for the chips. Departments without offers are left out. */
  counts: { scope: DealScope; label: string; count: number }[];
  total: number;
}

/** Offers the register cannot place are "other", not "unsorted": nobody needs to sort them. */
const dealDepartmentName = (id: DepartmentId) => (id === "okand" ? "Övrigt" : DEPARTMENT_BY_ID[id].name);

const byTitle = (a: DealRow, b: DealRow) =>
  a.deal.title.localeCompare(b.deal.title, "sv") || a.deal.chain.localeCompare(b.deal.chain, "sv");

/** Cheapest per kilo or litre first, as `rankDeals` orders them. */
function byUnitPrice(rows: DealRow[]): DealRow[] {
  const rowOf = new Map(rows.map((r) => [r.deal, r]));
  return rankDeals([...rowOf.keys()], []).map((d) => rowOf.get(d)!);
}

/**
 * Narrows and groups offers for browsing. A search looks through every offer,
 * whatever scope is chosen: someone typing "kaffe" wants all the coffee.
 * `forYou` is null where there is no list to relate the offers to.
 * `cheapestFirst` puts what a search finds in order of price per kilo or litre, for those
 * who want to see that: a search is for one kind of thing, so the prices can be compared.
 */
export function exploreDeals(
  rows: readonly DealRow[],
  scope: DealScope,
  query: string,
  forYou: readonly ForYouGroup[] | null,
  cheapestFirst = false,
): DealExplorer {
  const q = query.trim();
  const found = q
    ? rows.filter((r) => fuzzyIncludes(q, `${r.deal.title} ${r.deal.brand ?? ""} ${r.deal.chain}`))
    : rows;
  const group = (id: DepartmentId): DealGroup => ({
    title: dealDepartmentName(id),
    dot: DEPARTMENT_BY_ID[id].dot,
    rows: q && cheapestFirst ? byUnitPrice(found.filter((r) => r.cat === id)) : found.filter((r) => r.cat === id).sort(byTitle),
  });

  const effective: DealScope = scope === "for-you" && (q || !forYou) ? "all" : scope;
  const groups: DealGroup[] =
    effective === "for-you"
      ? // These come ranked, best first, and say how many to show at once.
        (forYou ?? []).map((g) => ({ title: g.title, rows: [...g.rows], limit: g.limit, dearer: [...g.dearer], price: g.price }))
      : effective === "all"
        ? DEPARTMENTS.map((d) => group(d.id))
        : [group(effective)];

  return {
    groups: groups.filter((g) => g.rows.length > 0 || (g.dearer?.length ?? 0) > 0),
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
 * Nothing is "for you" and nothing is on a list.
 */
export function genericDealRows(deals: readonly Deal[], storeIds: readonly string[], matcher: Matcher): DealRow[] {
  return deals
    .filter((d) => storeIds.includes(d.storeId))
    .map((deal) => ({
      deal,
      inList: false,
      related: [],
      relevant: false,
      cat: matcher.product(matcher.match(deal.title)?.key ?? "")?.cat ?? "okand",
      versus: null,
    }));
}
