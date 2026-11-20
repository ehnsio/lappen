import type { DepartmentId } from "./departments";
import { cleanKnownPrice } from "./price";
import { norm, shoppingDay, type Priority } from "./text";
import {
  CHAIN_STORES,
  DEFAULT_STORES,
  MAX_STORES,
  STORE_ID_PATTERN,
  type Bought,
  type Item,
  type KnownPrice,
  type Member,
  type StoreRef,
  type Tag,
} from "./types";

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
  /**
   * How often each thing has been put on the list, keyed by `norm(text)`: what
   * "Brukar köpa" is built from. Counted when added, not when checked off,
   * because people forget to check things off but always add what they need.
   * (The field keeps its first name; lists already stored use it.)
   */
  purchases: Record<string, Purchase>;
  /** Who has opened the list, keyed by a random id each device makes for itself. */
  members?: Record<string, Member>;
  /** Chains chosen before stores could be picked one by one. Read only until the list picks stores. */
  chains?: string[];
  /** The stores whose deals this list shows ("Mina butiker"). Missing until the list changes them. */
  stores?: StoreRef[];
  /**
   * What the household usually pays for a thing ("Vårt pris"), keyed by `norm(text)` like the
   * learned departments: it belongs to the words the household writes, not to a product, and
   * is there again the next time the same thing is put on the list.
   */
  prices?: Record<string, KnownPrice>;
}

/**
 * The stores a list follows: its own choice; before it has made one, the chains it chose
 * earlier; and if it never chose, the usual chains.
 */
export const storesOf = (state: ListState): StoreRef[] =>
  state.stores ?? (state.chains ? CHAIN_STORES.filter((s) => state.chains!.includes(s.chain)) : [...DEFAULT_STORES]);

export function emptyList(name = "Hemma"): ListState {
  return { name, items: [], tags: [], learned: {}, purchases: {} };
}

/**
 * Every change to a list is one of these. They carry all the data they need
 * (ids, names, timestamps), so applying one gives the same result on the
 * device and, later, on the server.
 */
export type Op =
  /** A device says it is on the list, under this name. Sent again when the name changes or a new day starts. */
  | { type: "join"; deviceId: string; name: string; at: string }
  /** From devices that have not updated yet: they pick whole chains. */
  | { type: "setChain"; chain: string; on: boolean }
  /** Follow a store's offers, or stop. */
  | { type: "setStore"; store: StoreRef; on: boolean }
  | { type: "setName"; name: string }
  /**
   * Insert or replace whole items. Used for adding and for undo.
   * `added` marks items a person just put on the list: only those are counted for "Brukar köpa".
   */
  | { type: "putItems"; items: Item[]; added?: boolean; at?: string }
  | { type: "removeItems"; ids: string[] }
  | { type: "setText"; id: string; text: string; prio?: Priority }
  | { type: "setBought"; ids: string[]; bought: Bought | null }
  | { type: "setPrio"; id: string; prio: Priority }
  | { type: "setPinned"; id: string; pinned: boolean }
  /** Pick a department by hand. The list remembers it for the same text. */
  | { type: "setCat"; id: string; cat: DepartmentId }
  | { type: "learn"; text: string; cat: DepartmentId }
  /** Note what the household usually pays for the thing a text means, or with null forget it. */
  | { type: "setPrice"; text: string; price: KnownPrice | null }
  /** Insert or replace a dish. */
  | { type: "putTag"; tag: Tag }
  /** Remove a dish. Its items stay on the list. */
  | { type: "removeTag"; id: string }
  | { type: "setItemTag"; id: string; tagId: string; on: boolean }
  /**
   * Remove bought items from the list. Pinned ones stay, unchecked.
   * With `beforeDay` only what was bought on an earlier shopping day is cleared:
   * that is the automatic clear each morning.
   */
  | { type: "clearBought"; at: string; beforeDay?: string };

const mapItem = (state: ListState, id: string, fn: (i: Item) => Item): ListState => ({
  ...state,
  items: state.items.map((i) => (i.id === id ? fn(i) : i)),
});

/** The add-counts with one text's count changed. A count that reaches zero is dropped. */
function counted(
  purchases: ListState["purchases"],
  text: string,
  change: 1 | -1,
  at?: string,
): ListState["purchases"] {
  const key = norm(text);
  if (!key) return purchases;
  const count = (purchases[key]?.count ?? 0) + change;
  const { [key]: old, ...rest } = purchases;
  if (count <= 0) return rest;
  return { ...rest, [key]: { text, count, last: at ?? old?.last ?? "" } };
}

export function applyOp(state: ListState, op: Op): ListState {
  switch (op.type) {
    case "join": {
      const before = state.members?.[op.deviceId];
      return {
        ...state,
        members: {
          ...state.members,
          [op.deviceId]: { name: op.name.trim().slice(0, 30), joinedAt: before?.joinedAt ?? op.at, seenAt: op.at },
        },
      };
    }
    case "setChain": {
      const store = CHAIN_STORES.find((s) => s.chain === op.chain);
      return store ? applyOp(state, { type: "setStore", store, on: op.on }) : state;
    }
    case "setStore": {
      const id = typeof op.store?.id === "string" && STORE_ID_PATTERN.test(op.store.id) ? op.store.id : null;
      if (!id) return state;
      const before = storesOf(state);
      const rest = before.filter((s) => s.id !== id);
      if (!op.on) return { ...state, stores: rest };
      // Already followed, or no room for one more.
      if (rest.length < before.length || rest.length >= MAX_STORES) return state;
      const store = { id, chain: String(op.store.chain).slice(0, 30), name: String(op.store.name).slice(0, 80) };
      return { ...state, stores: [...rest, store] };
    }
    case "setName":
      return op.name.trim() ? { ...state, name: op.name.trim() } : state;
    case "putItems": {
      const incoming = new Map(op.items.map((i) => [i.id, i]));
      const kept = state.items.map((i) => {
        const next = incoming.get(i.id);
        incoming.delete(i.id);
        return next ?? i;
      });
      const next = { ...state, items: [...kept, ...incoming.values()] };
      if (!op.added) return next;
      return { ...next, purchases: op.items.reduce((p, i) => counted(p, i.text, 1, op.at), state.purchases) };
    }
    case "removeItems": {
      const ids = new Set(op.ids);
      return { ...state, items: state.items.filter((i) => !ids.has(i.id)) };
    }
    case "setText": {
      const before = state.items.find((i) => i.id === op.id);
      if (!op.text || !before) return state;
      // A corrected text takes its count with it, so a typo does not linger as a suggestion.
      const moved = counted(counted(state.purchases, before.text, -1), op.text, 1);
      return {
        ...mapItem(state, op.id, (i) => {
          const next: Item = { ...i, text: op.text, prio: op.prio ?? i.prio };
          // A text changed into something else no longer means the product picked from an offer.
          if (norm(op.text) !== norm(i.text)) delete next.product;
          return next;
        }),
        purchases: norm(before.text) in state.purchases ? moved : state.purchases,
      };
    }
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
    case "setPrice": {
      const key = typeof op.text === "string" ? norm(op.text) : "";
      const price = cleanKnownPrice(op.price);
      // Something that is not a price changes nothing; null takes the price away.
      if (!key || key.length > 80 || (op.price !== null && !price)) return state;
      const prices = { ...state.prices };
      delete prices[key];
      if (price) prices[key] = price;
      return { ...state, prices };
    }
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
      const due = (i: Item) => !!i.bought && (!op.beforeDay || shoppingDay(i.bought.at) < op.beforeDay);
      return {
        ...state,
        items: state.items
          .filter((i) => !due(i) || i.pinned)
          .map((i) => (due(i) ? { ...i, bought: null } : i)),
      };
    }
  }
}
