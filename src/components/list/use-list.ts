"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { place } from "@/core/classify";
import { DEPARTMENT_BY_ID, type DepartmentId } from "@/core/departments";
import { storesOf, type ListState, type Op } from "@/core/ops";
import { matcher } from "@/core/register";
import { norm, parseText, shoppingDay, type Priority } from "@/core/text";
import type { Deal, Item, KnownPrice, StoreRef, Tag } from "@/core/types";
import {
  buildView,
  NO_FILTERS,
  planAdd,
  suggestions,
  type Filters,
  type ListView,
  type Suggestion,
} from "@/core/view";
import { deviceId, newId, rememberList, useDeviceName } from "@/store/device";
import { useDeals } from "@/store/deals";
import { readFilters, saveFilters } from "@/store/filters";
import { listStore, useListSnapshot, type SyncStatus } from "@/store/list-store";
import { track, trackList } from "@/store/track";

export interface Toast {
  text: string;
  /** Ops that undo what the toast reports. */
  undo: Op[];
}

export interface Pending {
  text: string;
  prio: Priority;
  /** The dish the item was being added for. */
  tagId: string | null;
}

/** What the add field says about the text being typed, before it is added. */
export interface LiveHint {
  now: boolean;
  /** Department name, or a note that Lappen will ask. */
  where: string;
  /** Register product the text matched, if any. */
  matches: string | null;
}

/** Something the add sheet put on the list, for the sheet to confirm. Newest first. */
export interface Added {
  id: string;
  /** Changes each time the same item is added again, so the confirmation can be shown anew. */
  seq: number;
  text: string;
  prio: Priority;
  /** Name of the department it landed in. */
  where: string;
  /** It was on the list already: nothing new was added. */
  already: boolean;
}

export interface MemberView {
  id: string;
  name: string;
  seenAt: string;
  /** This device. */
  me: boolean;
}

export interface ListController {
  slug: string;
  /** Everyone who has opened the list, this device first, then the most recently active. */
  members: MemberView[];
  state: ListState;
  status: SyncStatus;
  /** The name this device signs check-offs with; empty if not given yet. */
  myName: string;
  rename(name: string): void;
  view: ListView;
  filters: Filters;
  query: string;
  pending: Pending | null;
  toast: Toast | null;
  live: LiveHint | null;
  suggestions: Suggestion[];
  /** True when what is typed can be added. */
  canAdd: boolean;
  setQuery(q: string): void;
  /** `via` says whether it was typed or picked among the suggestions. */
  add(raw: string, via?: "typed" | "suggestion"): void;
  /** What has been added since the add sheet opened. */
  added: Added[];
  /** Take back one of them. */
  undoAdded(id: string): void;
  clearAdded(): void;
  resolvePending(cat: DepartmentId | null): void;
  toggleBought(id: string, via?: "tap" | "swipe"): void;
  remove(id: string): void;
  setText(id: string, raw: string): void;
  setPrio(id: string, prio: Priority): void;
  setPinned(id: string, pinned: boolean): void;
  setCat(id: string, cat: DepartmentId): void;
  markAll(): void;
  clearBought(): void;
  /** The dish new items are added for, if any. */
  target: Tag | null;
  setTarget(tagId: string | null): void;
  /** Creates a dish. With `forItem` the item is tagged; otherwise the list focuses on the new dish. */
  createTag(input: { name: string; when: string; style: number; forItem?: string }): void;
  removeTag(id: string): void;
  toggleItemTag(id: string, tagId: string): void;
  toggleFocus(tagId: string): void;
  toggleHidden(tagId: string): void;
  togglePrio(prio: Priority): void;
  toggleOnlyNow(): void;
  toggleOnlyDeals(): void;
  /** The stores whose deals this list shows. Shared with everyone on the list. */
  stores: StoreRef[];
  setStore(store: StoreRef, on: boolean): void;
  /** Put the product of an offer on the list. */
  addDeal(deal: Deal): void;
  /**
   * Note what the household usually pays for the thing a text means ("Vårt pris"), or with
   * null forget it. `via` says whether it was typed or picked from a store's search.
   */
  setPrice(text: string, price: Omit<KnownPrice, "at"> | null, via?: "typed" | "store"): void;
  /** Back to the whole list. Hidden dishes and priorities stay hidden. */
  clearFilters(): void;
  /** Show everything, hidden dishes and priorities included. */
  resetFilters(): void;
  undo(): void;
}

const TOAST_MS = 5000;

const newItem = (text: string, prio: Priority, cat: DepartmentId | null, tagId: string | null): Item => ({
  id: newId(),
  text,
  prio,
  cat,
  pinned: false,
  tagIds: tagId ? [tagId] : [],
  bought: null,
});

const toggle = <T,>(list: T[], value: T): T[] =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

export function useListController(slug: string): ListController | null {
  const snapshot = useListSnapshot(slug);
  // Until the server has answered for a link this device has not seen, there is no list:
  // nothing to show, and nothing to write to.
  const known = snapshot && snapshot.status !== "loading" && snapshot.status !== "missing";
  const state = known ? snapshot.state : null;
  const myName = useDeviceName();
  const [filters, setFilters] = useState<Filters>(() => readFilters(slug));
  // What is hidden stays hidden the next time the list is opened on this device.
  const { hiddenTags, hiddenPrios } = filters;
  useEffect(() => saveFilters(slug, { hiddenTags, hiddenPrios }), [slug, hiddenTags, hiddenPrios]);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [addedLog, setAddedLog] = useState<{ id: string; seq: number; already: boolean }[]>([]);
  const addedSeq = useRef(0);

  const stores = useMemo(() => (state ? storesOf(state) : []), [state]);
  const deals = useDeals(useMemo(() => stores.map((s) => s.id), [stores]));
  const view = useMemo(
    () => (state ? buildView(state, filters, matcher, deals) : null),
    [state, filters, deals],
  );
  const sugs = useMemo(() => (state ? suggestions(state, query) : []), [state, query]);

  const name = state?.name;
  useEffect(() => {
    if (name) rememberList({ slug, name });
  }, [slug, name]);

  useEffect(() => () => clearTimeout(toastTimer.current), []);

  // Usage events are about this list while it is open, and say once per visit that it was opened.
  useEffect(() => {
    trackList(slug);
    return () => trackList(null);
  }, [slug]);
  const opened = useRef(false);
  const joined = useRef(false);
  useEffect(() => {
    if (!state || opened.current) return;
    opened.current = true;
    track("list_opened", {
      members: Object.keys(state.members ?? {}).length,
      open_items: state.items.filter((i) => !i.bought).length,
      dishes: state.tags.length,
      stores: storesOf(state).length,
    });
  }, [state]);

  // Tell the list this device is on it: once, again if the name changes, and once per
  // day after that so others can see who is still around.
  useEffect(() => {
    if (!state) return;
    const me = state.members?.[deviceId()];
    const today = shoppingDay(new Date());
    if (me && me.name === myName && shoppingDay(me.seenAt) >= today) return;
    if (!me && !joined.current) {
      joined.current = true;
      track("list_joined", { members_before: Object.keys(state.members ?? {}).length });
    }
    listStore(slug).dispatch({ type: "join", deviceId: deviceId(), name: myName, at: new Date().toISOString() });
  }, [slug, state, myName]);

  // Each morning, what was bought on an earlier day leaves the list and is counted
  // under "Brukar köpa". It happens when someone has the list open, not on a timer on the server.
  useEffect(() => {
    if (!state) return;
    const clearOld = () => {
      const today = shoppingDay(new Date());
      const stale = listStore(slug)
        .get()
        .state.items.some((i) => i.bought && shoppingDay(i.bought.at) < today);
      if (stale) listStore(slug).dispatch({ type: "clearBought", at: new Date().toISOString(), beforeDay: today });
    };
    clearOld();
    document.addEventListener("visibilitychange", clearOld);
    return () => document.removeEventListener("visibilitychange", clearOld);
  }, [slug, state]);

  if (!snapshot || !state || !view) return null;

  const store = listStore(slug);
  const find = (id: string) => store.get().state.items.find((i) => i.id === id);

  const showToast = (next: Toast) => {
    setToast(next);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  };
  /** Marks a putItems as a person adding to the list, which is what "Brukar köpa" counts. */
  const addedNow = () => ({ added: true, at: new Date().toISOString() });
  const boughtNow = () => ({ by: myName, at: new Date().toISOString() });
  const trackAdded = (via: "typed" | "suggestion" | "offer", prio: Priority, tagId: string | null, already = false) =>
    track("item_added", { via, now: prio === 1, for_dish: !!tagId, already });

  /** Notes what was just put on the list, oldest first, so the add sheet can say so. */
  const logAdded = (...entries: { id: string; already: boolean }[]) => {
    const next = entries.map((e) => ({ ...e, seq: ++addedSeq.current })).reverse();
    setAddedLog((log) => [...next, ...log.filter((l) => !next.some((n) => n.id === l.id))]);
  };
  // Looked up in the list as it is now: what someone else has removed since is not claimed as added.
  const added: Added[] = addedLog.flatMap((entry) => {
    const item = state.items.find((i) => i.id === entry.id);
    if (!item) return [];
    const where = DEPARTMENT_BY_ID[place(item, state.learned, matcher).cat].name;
    return [{ ...entry, text: item.text, prio: item.prio, where }];
  });

  const target = state.tags.find((t) => t.id === targetId) ?? null;
  const typed = parseText(query);
  let live: LiveHint | null = null;
  if (typed.text) {
    const placed = place({ text: typed.text, cat: null }, state.learned, matcher);
    const product = placed.match && matcher.product(placed.match.key);
    live = {
      now: typed.prio === 1,
      where: placed.unsure ? "vi frågar var den finns" : DEPARTMENT_BY_ID[placed.cat].name,
      matches: product ? product.name : null,
    };
  }

  const mine = deviceId();
  const members: MemberView[] = Object.entries(state.members ?? {})
    .map(([id, m]) => ({ id, name: m.name, seenAt: m.seenAt, me: id === mine }))
    .sort((a, b) => Number(b.me) - Number(a.me) || b.seenAt.localeCompare(a.seenAt));

  return {
    slug,
    members,
    state,
    status: snapshot.status,
    myName,
    rename(name) {
      store.dispatch({ type: "setName", name });
      track("list_renamed");
    },
    view,
    filters,
    query,
    pending,
    toast,
    live,
    suggestions: sugs,
    canAdd: !!typed.text,
    setQuery,

    add(raw, via = "typed") {
      const tagId = target?.id ?? null;
      const plan = planAdd(raw, store.get().state, matcher, tagId);
      if (plan.kind === "empty") return;
      setQuery("");
      const log: { id: string; already: boolean }[] = [];
      // An unanswered question must not swallow what was typed: it goes to Osorterat.
      if (pending) {
        const skipped = newItem(pending.text, pending.prio, "okand", pending.tagId);
        store.dispatch({ type: "putItems", items: [skipped], ...addedNow() });
        log.push({ id: skipped.id, already: false });
        track("department_answered", { picked: false });
        trackAdded("typed", pending.prio, pending.tagId);
      }
      setPending(null);
      if (plan.kind === "ask") {
        setPending({ text: plan.text, prio: plan.prio, tagId });
        track("department_asked");
      } else if (plan.kind === "existing") {
        store.dispatch({ type: "putItems", items: [plan.item] });
        log.push({ id: plan.item.id, already: true });
        trackAdded(via, plan.item.prio, tagId, true);
      } else {
        const item = newItem(plan.text, plan.prio, null, tagId);
        store.dispatch({ type: "putItems", items: [item], ...addedNow() });
        log.push({ id: item.id, already: false });
        trackAdded(via, plan.prio, tagId);
      }
      logAdded(...log);
    },

    added,
    undoAdded(id) {
      store.dispatch({ type: "removeItems", ids: [id] });
      setAddedLog((log) => log.filter((l) => l.id !== id));
      track("undo_used", { of: "added" });
    },
    clearAdded: () => setAddedLog([]),

    resolvePending(cat) {
      if (!pending) return;
      setPending(null);
      const item = newItem(pending.text, pending.prio, cat ?? "okand", pending.tagId);
      const add: Op = { type: "putItems", items: [item], ...addedNow() };
      if (cat) store.dispatch(add, { type: "learn", text: pending.text, cat });
      else store.dispatch(add);
      logAdded({ id: item.id, already: false });
      track("department_answered", { picked: !!cat });
      trackAdded("typed", pending.prio, pending.tagId);
    },

    toggleBought(id, via = "tap") {
      const item = find(id);
      if (!item) return;
      if (item.bought) {
        store.dispatch({ type: "setBought", ids: [id], bought: null });
        track("item_unchecked", { via });
        return;
      }
      store.dispatch({ type: "setBought", ids: [id], bought: boughtNow() });
      track("items_checked", { via, count: 1 });
      showToast({ text: `${item.text} avbockad`, undo: [{ type: "setBought", ids: [id], bought: null }] });
    },

    remove(id) {
      const item = find(id);
      if (!item) return;
      store.dispatch({ type: "removeItems", ids: [id] });
      track("item_removed");
      showToast({ text: `${item.text} borttagen`, undo: [{ type: "putItems", items: [item] }] });
    },

    setText(id, raw) {
      const { text, prio } = parseText(raw);
      const item = find(id);
      if (!text || !item || (text === item.text && prio !== 1)) return;
      store.dispatch({ type: "setText", id, text, prio: prio === 1 ? 1 : undefined });
      track("item_edited", { what: "text" });
    },

    setPrio(id, prio) {
      store.dispatch({ type: "setPrio", id, prio });
      track("item_edited", { what: "priority" });
    },
    setPinned(id, pinned) {
      store.dispatch({ type: "setPinned", id, pinned });
      track("item_edited", { what: "pinned" });
    },
    setCat(id, cat) {
      store.dispatch({ type: "setCat", id, cat });
      track("item_edited", { what: "department" });
    },

    markAll() {
      const ids = view.shownOpenIds;
      if (ids.length === 0) return;
      store.dispatch({ type: "setBought", ids, bought: boughtNow() });
      track("items_checked", { via: "all", count: ids.length });
      showToast({
        text: ids.length === 1 ? "1 vara avbockad" : `${ids.length} varor avbockade`,
        undo: [{ type: "setBought", ids, bought: null }],
      });
    },

    clearBought() {
      const before = store.get().state.items.filter((i) => i.bought);
      if (before.length === 0) return;
      store.dispatch({ type: "clearBought", at: new Date().toISOString() });
      track("bought_cleared", { count: before.length });
      showToast({
        text: "Avbockade rensade. Fästa varor är kvar.",
        undo: [{ type: "putItems", items: before }],
      });
    },

    target,
    setTarget: setTargetId,

    createTag({ name, when, style, forItem }) {
      const tag: Tag = { id: newId(), name: name.trim(), when: when.trim(), style };
      if (!tag.name) return;
      track("dish_created", { for_item: !!forItem, with_date: !!tag.when });
      if (forItem) {
        store.dispatch({ type: "putTag", tag }, { type: "setItemTag", id: forItem, tagId: tag.id, on: true });
        return;
      }
      store.dispatch({ type: "putTag", tag });
      setFilters((f) => ({ ...f, focus: [tag.id] }));
      setTargetId(tag.id);
    },

    removeTag(id) {
      const before = store.get().state;
      const tag = before.tags.find((t) => t.id === id);
      if (!tag) return;
      store.dispatch({ type: "removeTag", id });
      track("dish_removed");
      showToast({
        text: `Rätten ”${tag.name}” borttagen`,
        undo: [
          { type: "putTag", tag },
          { type: "putItems", items: before.items.filter((i) => i.tagIds.includes(id)) },
        ],
      });
    },

    toggleItemTag(id, tagId) {
      const item = find(id);
      if (!item) return;
      store.dispatch({ type: "setItemTag", id, tagId, on: !item.tagIds.includes(tagId) });
      track("item_edited", { what: "dish" });
    },

    toggleFocus(tagId) {
      const focus = toggle(filters.focus, tagId);
      // Focusing a hidden dish shows it again, and new items go to the dish in focus.
      setFilters({ ...filters, focus, hiddenTags: filters.hiddenTags.filter((t) => t !== tagId) });
      setTargetId(focus.length === 1 ? focus[0] : null);
      track("filter_changed", { filter: "dish", on: focus.includes(tagId) });
    },
    toggleHidden(tagId) {
      setFilters((f) => ({
        ...f,
        hiddenTags: toggle(f.hiddenTags, tagId),
        focus: f.focus.filter((t) => t !== tagId),
      }));
      track("filter_changed", { filter: "hide_dish", on: !filters.hiddenTags.includes(tagId) });
    },
    togglePrio(prio) {
      setFilters((f) => ({ ...f, hiddenPrios: toggle(f.hiddenPrios, prio) }));
      track("filter_changed", { filter: "priority", on: !filters.hiddenPrios.includes(prio) });
    },
    toggleOnlyNow() {
      setFilters((f) => ({ ...f, onlyNow: !f.onlyNow }));
      track("filter_changed", { filter: "now", on: !filters.onlyNow });
    },
    toggleOnlyDeals() {
      setFilters((f) => ({ ...f, onlyDeals: !f.onlyDeals }));
      track("filter_changed", { filter: "offers", on: !filters.onlyDeals });
    },
    stores,
    setStore: (which, on) => store.dispatch({ type: "setStore", store: which, on }),
    addDeal(deal) {
      // An offer the register does not know has no department: it lands in Osorterat.
      const item: Item = {
        ...newItem(deal.title, 2, deal.productKey ? null : "okand", null),
        // Which one of all the "Kaffe" was meant: the one shopping sees the same picture as in the offers.
        product: {
          chain: deal.chain,
          storeId: deal.storeId,
          store: stores.find((s) => s.id === deal.storeId)?.name ?? deal.chain,
          title: deal.title,
          brand: deal.brand,
          volume: deal.volume,
          image: deal.image ?? null,
        },
      };
      store.dispatch({ type: "putItems", items: [item], ...addedNow() });
      trackAdded("offer", 2, null);
      showToast({ text: `${deal.title} tillagd`, undo: [{ type: "removeItems", ids: [item.id] }] });
    },
    setPrice(text, price, via = "typed") {
      const before = store.get().state.prices?.[norm(text)];
      if (!price) {
        if (!before) return;
        store.dispatch({ type: "setPrice", text, price: null });
        track("price_removed");
        return;
      }
      store.dispatch({ type: "setPrice", text, price: { ...price, at: new Date().toISOString() } });
      const unit = price.unit === "kg" || price.unit === "l" || price.unit === "st" ? price.unit : "other";
      track("price_set", { via, unit, changed: !!before });
    },
    clearFilters() {
      setFilters((f) => ({ ...f, onlyNow: false, onlyDeals: false, focus: [] }));
      setTargetId(null);
      track("filter_changed", { filter: "all", on: true });
    },
    resetFilters() {
      setFilters(NO_FILTERS);
      setTargetId(null);
      track("filter_changed", { filter: "reset", on: true });
    },

    undo() {
      if (!toast) return;
      store.dispatch(...toast.undo);
      track("undo_used", { of: "toast" });
      clearTimeout(toastTimer.current);
      setToast(null);
    },
  };
}

/** "Sambon 17:42", or "Du 17:38" for what this device checked off. Times are in the device's time zone. */
export function boughtLabel(bought: { by: string; at: string }, myName: string): string {
  const who = !bought.by ? "Någon" : bought.by === myName ? "Du" : bought.by;
  return `${who} ${new Date(bought.at).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" })}`;
}
