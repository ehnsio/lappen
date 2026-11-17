import type { DepartmentId } from "./departments";
import { norm, type Priority } from "./text";
import type { Bought, Item, Tag } from "./types";

export interface Purchase {
  /** The text as last written. */
  text: string;
  count: number;
  /** ISO timestamp. */
  last: string;
}

/** Everything in a list that is shared between the people using it. */
export interface ListState {
  name: string;
  items: Item[];
  tags: Tag[];
  /** Departments this list has picked for a free text, keyed by `norm(text)`. */
  learned: Record<string, DepartmentId>;
  /** Purchase history behind "Brukar köpa", keyed by `norm(text)`. */
  purchases: Record<string, Purchase>;
}

export function emptyList(name = "Hemma"): ListState {
  return { name, items: [], tags: [], learned: {}, purchases: {} };
}

/**
 * Every change to a list is one of these. They carry all the data they need
 * (ids, names, timestamps), so applying one gives the same result on the
 * device and, later, on the server.
 */
export type Op =
  /** Insert or replace whole items. Used for adding and for undo. */
  | { type: "putItems"; items: Item[] }
  | { type: "removeItems"; ids: string[] }
  | { type: "setText"; id: string; text: string; prio?: Priority }
  | { type: "setBought"; ids: string[]; bought: Bought | null }
  | { type: "setPrio"; id: string; prio: Priority }
  | { type: "setPinned"; id: string; pinned: boolean }
  /** Pick a department by hand. The list remembers it for the same text. */
  | { type: "setCat"; id: string; cat: DepartmentId }
  | { type: "learn"; text: string; cat: DepartmentId }
  /** Insert or replace a dish. */
  | { type: "putTag"; tag: Tag }
  /** Remove a dish. Its items stay on the list. */
  | { type: "removeTag"; id: string }
  | { type: "setItemTag"; id: string; tagId: string; on: boolean }
  /** Remove bought items and count them as purchases. Pinned ones stay, unchecked. */
  | { type: "clearBought"; at: string };

const mapItem = (state: ListState, id: string, fn: (i: Item) => Item): ListState => ({
  ...state,
  items: state.items.map((i) => (i.id === id ? fn(i) : i)),
});

export function applyOp(state: ListState, op: Op): ListState {
  switch (op.type) {
    case "putItems": {
      const incoming = new Map(op.items.map((i) => [i.id, i]));
      const kept = state.items.map((i) => {
        const next = incoming.get(i.id);
        incoming.delete(i.id);
        return next ?? i;
      });
      return { ...state, items: [...kept, ...incoming.values()] };
    }
    case "removeItems": {
      const ids = new Set(op.ids);
      return { ...state, items: state.items.filter((i) => !ids.has(i.id)) };
    }
    case "setText":
      if (!op.text) return state;
      return mapItem(state, op.id, (i) => ({ ...i, text: op.text, prio: op.prio ?? i.prio }));
    case "setBought": {
      const ids = new Set(op.ids);
      return {
        ...state,
        items: state.items.map((i) => (ids.has(i.id) ? { ...i, bought: op.bought } : i)),
      };
    }
    case "setPrio":
      return mapItem(state, op.id, (i) => ({ ...i, prio: op.prio }));
    case "setPinned":
      return mapItem(state, op.id, (i) => ({ ...i, pinned: op.pinned }));
    case "setCat": {
      const item = state.items.find((i) => i.id === op.id);
      if (!item) return state;
      return {
        ...mapItem(state, op.id, (i) => ({ ...i, cat: op.cat })),
        learned: { ...state.learned, [norm(item.text)]: op.cat },
      };
    }
    case "learn":
      return { ...state, learned: { ...state.learned, [norm(op.text)]: op.cat } };
    case "putTag": {
      const exists = state.tags.some((t) => t.id === op.tag.id);
      return {
        ...state,
        tags: exists ? state.tags.map((t) => (t.id === op.tag.id ? op.tag : t)) : [...state.tags, op.tag],
      };
    }
    case "removeTag":
      return {
        ...state,
        tags: state.tags.filter((t) => t.id !== op.id),
        items: state.items.map((i) =>
          i.tagIds.includes(op.id) ? { ...i, tagIds: i.tagIds.filter((t) => t !== op.id) } : i,
        ),
      };
    case "setItemTag":
      return mapItem(state, op.id, (i) => {
        const rest = i.tagIds.filter((t) => t !== op.tagId);
        return { ...i, tagIds: op.on ? [...rest, op.tagId] : rest };
      });
    case "clearBought": {
      const purchases = { ...state.purchases };
      for (const i of state.items) {
        if (!i.bought) continue;
        const key = norm(i.text);
        if (!key) continue;
        purchases[key] = { text: i.text, count: (purchases[key]?.count ?? 0) + 1, last: op.at };
      }
      return {
        ...state,
        purchases,
        items: state.items
          .filter((i) => !i.bought || i.pinned)
          .map((i) => (i.bought ? { ...i, bought: null } : i)),
      };
    }
  }
}
