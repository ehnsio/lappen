"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { place } from "@/core/classify";
import { DEPARTMENT_BY_ID, type DepartmentId } from "@/core/departments";
import type { ListState, Op } from "@/core/ops";
import { matcher } from "@/core/register";
import { parseText, type Priority } from "@/core/text";
import type { Item, Tag } from "@/core/types";
import {
  buildView,
  NO_FILTERS,
  planAdd,
  suggestions,
  type Filters,
  type ListView,
  type Suggestion,
} from "@/core/view";
import { newId, rememberList } from "@/store/device";
import { listStore, useListState } from "@/store/list-store";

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

export interface ListController {
  state: ListState;
  view: ListView;
  filters: Filters;
  query: string;
  pending: Pending | null;
  toast: Toast | null;
  live: LiveHint | null;
  suggestions: Suggestion[];
  /** True when the typed text is not one of the suggestions. */
  showCustom: boolean;
  setQuery(q: string): void;
  add(raw: string): void;
  resolvePending(cat: DepartmentId | null): void;
  toggleBought(id: string): void;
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
  const state = useListState(slug);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const view = useMemo(() => (state ? buildView(state, filters, matcher) : null), [state, filters]);
  const sugs = useMemo(() => (state ? suggestions(state, query) : []), [state, query]);

  const name = state?.name;
  useEffect(() => {
    if (name) rememberList({ slug, name });
  }, [slug, name]);

  useEffect(() => () => clearTimeout(toastTimer.current), []);

  if (!state || !view) return null;

  const store = listStore(slug);
  const find = (id: string) => store.get().items.find((i) => i.id === id);

  const showToast = (next: Toast) => {
    setToast(next);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  };
  // "Du" until the device has a name; the name prompt arrives with sharing.
  const boughtNow = () => ({ by: "Du", at: new Date().toISOString() });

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
  const typedLower = typed.text.toLowerCase();

  return {
    state,
    view,
    filters,
    query,
    pending,
    toast,
    live,
    suggestions: sugs,
    showCustom: !!typed.text && !sugs.some((s) => s.text.toLowerCase() === typedLower),
    setQuery,

    add(raw) {
      const tagId = target?.id ?? null;
      const plan = planAdd(raw, store.get(), matcher, tagId);
      if (plan.kind === "empty") return;
      setQuery("");
      // An unanswered question must not swallow what was typed: it goes to Osorterat.
      if (pending) {
        store.dispatch({ type: "putItems", items: [newItem(pending.text, pending.prio, "okand", pending.tagId)] });
      }
      setPending(null);
      if (plan.kind === "ask") setPending({ text: plan.text, prio: plan.prio, tagId });
      else if (plan.kind === "existing") store.dispatch({ type: "putItems", items: [plan.item] });
      else store.dispatch({ type: "putItems", items: [newItem(plan.text, plan.prio, null, tagId)] });
    },

    resolvePending(cat) {
      if (!pending) return;
      setPending(null);
      const add: Op = { type: "putItems", items: [newItem(pending.text, pending.prio, cat ?? "okand", pending.tagId)],
      };
      if (cat) store.dispatch(add, { type: "learn", text: pending.text, cat });
      else store.dispatch(add);
    },

    toggleBought(id) {
      const item = find(id);
      if (!item) return;
      if (item.bought) {
        store.dispatch({ type: "setBought", ids: [id], bought: null });
        return;
      }
      store.dispatch({ type: "setBought", ids: [id], bought: boughtNow() });
      showToast({ text: `${item.text} avbockad`, undo: [{ type: "setBought", ids: [id], bought: null }] });
    },

    remove(id) {
      const item = find(id);
      if (!item) return;
      store.dispatch({ type: "removeItems", ids: [id] });
      showToast({ text: `${item.text} borttagen`, undo: [{ type: "putItems", items: [item] }] });
    },

    setText(id, raw) {
      const { text, prio } = parseText(raw);
      const item = find(id);
      if (!text || !item || (text === item.text && prio !== 1)) return;
      store.dispatch({ type: "setText", id, text, prio: prio === 1 ? 1 : undefined });
    },

    setPrio: (id, prio) => store.dispatch({ type: "setPrio", id, prio }),
    setPinned: (id, pinned) => store.dispatch({ type: "setPinned", id, pinned }),
    setCat: (id, cat) => store.dispatch({ type: "setCat", id, cat }),

    markAll() {
      const ids = view.shownOpenIds;
      if (ids.length === 0) return;
      store.dispatch({ type: "setBought", ids, bought: boughtNow() });
      showToast({
        text: ids.length === 1 ? "1 vara avbockad" : `${ids.length} varor avbockade`,
        undo: [{ type: "setBought", ids, bought: null }],
      });
    },

    clearBought() {
      const before = store.get().items.filter((i) => i.bought);
      if (before.length === 0) return;
      store.dispatch({ type: "clearBought", at: new Date().toISOString() });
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
      if (forItem) {
        store.dispatch({ type: "putTag", tag }, { type: "setItemTag", id: forItem, tagId: tag.id, on: true });
        return;
      }
      store.dispatch({ type: "putTag", tag });
      setFilters((f) => ({ ...f, focus: [tag.id] }));
      setTargetId(tag.id);
    },

    removeTag(id) {
      const before = store.get();
      const tag = before.tags.find((t) => t.id === id);
      if (!tag) return;
      store.dispatch({ type: "removeTag", id });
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
      if (item) store.dispatch({ type: "setItemTag", id, tagId, on: !item.tagIds.includes(tagId) });
    },

    toggleFocus(tagId) {
      const focus = toggle(filters.focus, tagId);
      // Focusing a hidden dish shows it again, and new items go to the dish in focus.
      setFilters({ ...filters, focus, hiddenTags: filters.hiddenTags.filter((t) => t !== tagId) });
      setTargetId(focus.length === 1 ? focus[0] : null);
    },
    toggleHidden: (tagId) =>
      setFilters((f) => ({
        ...f,
        hiddenTags: toggle(f.hiddenTags, tagId),
        focus: f.focus.filter((t) => t !== tagId),
      })),
    togglePrio: (prio) => setFilters((f) => ({ ...f, hiddenPrios: toggle(f.hiddenPrios, prio) })),
    toggleOnlyNow: () => setFilters((f) => ({ ...f, onlyNow: !f.onlyNow })),
    clearFilters() {
      setFilters((f) => ({ ...f, onlyNow: false, focus: [] }));
      setTargetId(null);
    },
    resetFilters() {
      setFilters(NO_FILTERS);
      setTargetId(null);
    },

    undo() {
      if (!toast) return;
      store.dispatch(...toast.undo);
      clearTimeout(toastTimer.current);
      setToast(null);
    },
  };
}

/** "17:42" in the device's time zone. */
export function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });
}
