"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { Deal } from "@/core/types";

/**
 * This week's deals in the stores that are followed. Kept on the device, store by store,
 * so they are there in the shop without reception, and refreshed at most once an hour.
 */
// Bump the version when the shape of a deal changes, so devices drop what they saved before.
const KEY = "lappen:deals:v3";
const OLD_KEYS = ["lappen:deals", "lappen:deals:v2"];
const MAX_AGE_MS = 60 * 60 * 1000;
const EMPTY_RETRY_MS = 60 * 1000;
const EMPTY: Deal[] = [];

interface Entry {
  at: number;
  deals: Deal[];
}

let byStore: Record<string, Entry> = {};
let started = false;
let loading = false;
/** Which stores each mounted view wants. */
const wanted = new Map<() => void, string[]>();
/** One array per set of stores, so a view that asks twice gets the same one back. */
const snapshots = new Map<string, { from: Record<string, Entry>; deals: Deal[] }>();

const stale = (id: string) => {
  const entry = byStore[id];
  // An empty answer may just mean the weekly import has not reached the store yet: ask again soon.
  return !entry || Date.now() - entry.at >= (entry.deals.length > 0 ? MAX_AGE_MS : EMPTY_RETRY_MS);
};

async function refresh() {
  const all = [...new Set([...wanted.values()].flat())];
  const ids = all.filter(stale).sort();
  if (loading || ids.length === 0) return;
  loading = true;
  try {
    const res = await fetch(`/api/deals?stores=${ids.join(",")}`);
    if (res.ok) {
      const data = (await res.json()) as { deals: Deal[] };
      const at = Date.now();
      // What nobody follows any more is not kept.
      const next: Record<string, Entry> = {};
      for (const id of all) if (byStore[id]) next[id] = byStore[id];
      for (const id of ids) next[id] = { at, deals: data.deals.filter((d) => d.storeId === id) };
      byStore = next;
      try {
        localStorage.setItem(KEY, JSON.stringify(byStore));
      } catch {
        // Storage full or blocked: the deals still show for this visit.
      }
      wanted.forEach((_, listener) => listener());
    }
  } catch {
    // Offline: keep showing what the device has.
  }
  loading = false;
  // Stores asked for while this was under way.
  if ([...new Set([...wanted.values()].flat())].some((id) => !byStore[id])) void refresh();
}

function start() {
  if (started) return;
  started = true;
  try {
    OLD_KEYS.forEach((k) => localStorage.removeItem(k));
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Record<string, Entry> | null;
    if (saved && typeof saved === "object") {
      // Offers that ran out since they were saved are dropped; the rest are good until the next refresh.
      const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm" }).format(new Date());
      byStore = Object.fromEntries(
        Object.entries(saved)
          .filter(([, e]) => e && Array.isArray(e.deals))
          .map(([id, e]) => [id, { at: e.at, deals: e.deals.filter((d) => d.validTo >= today) }]),
      );
    }
  } catch {
    // Nothing saved, or unreadable.
  }
}

/** `key` is the stores in the order they were chosen, which is the order their offers come in. */
function read(key: string): Deal[] {
  if (!key) return EMPTY;
  const cached = snapshots.get(key);
  if (cached?.from === byStore) return cached.deals;
  const deals = key.split(",").flatMap((id) => byStore[id]?.deals ?? []);
  // The same offers as before are the same array, so nothing redraws for a refresh that changed nothing.
  const same = cached && cached.deals.length === deals.length && cached.deals.every((d, i) => d === deals[i]);
  const next = { from: byStore, deals: same ? cached.deals : deals.length > 0 ? deals : EMPTY };
  snapshots.set(key, next);
  return next.deals;
}

/** The deals in these stores. Empty until they have been fetched, or when there are none. */
export function useDeals(storeIds: readonly string[]): Deal[] {
  const order = storeIds.join(",");
  const key = [...storeIds].sort().join(",");
  const subscribe = useCallback(
    (listener: () => void) => {
      start();
      wanted.set(listener, key ? key.split(",") : []);
      void refresh();
      const onVisible = () => {
        if (!document.hidden) void refresh();
      };
      document.addEventListener("visibilitychange", onVisible);
      return () => {
        wanted.delete(listener);
        document.removeEventListener("visibilitychange", onVisible);
      };
    },
    [key],
  );
  return useSyncExternalStore(
    subscribe,
    () => read(order),
    () => EMPTY,
  );
}
