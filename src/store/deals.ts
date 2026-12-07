"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { Deal } from "@/core/types";

/**
 * The deals in the stores that are followed: those running now and next week's (see
 * `weekOf`), as the server sends them. Kept on the device, store by store,
 * so they are there in the shop without reception, and asked for again whenever the app is
 * opened or comes back into view. What the device has shows until the answer is in.
 */
// Bump the version when the shape of a deal changes, so devices drop what they saved before.
const KEY = "lappen:deals:v3";
const OLD_KEYS = ["lappen:deals", "lappen:deals:v2"];
/** Opening the app again within this long does not ask again: the answer would be the same. */
const FRESH_MS = 60 * 1000;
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
const snapshots = new Map<string, { from: Record<string, Entry>; day: string; deals: Deal[] }>();

const stale = (id: string) => {
  const entry = byStore[id];
  return !entry || Date.now() - entry.at >= FRESH_MS;
};

/** Today in Sweden, as offers give their dates: 2026-12-07. */
const SWEDISH_DAY = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm" });
const today = () => SWEDISH_DAY.format(new Date());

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
      byStore = Object.fromEntries(Object.entries(saved).filter(([, e]) => e && Array.isArray(e.deals)));
    }
  } catch {
    // Nothing saved, or unreadable.
  }
}

/**
 * `key` is the stores in the order they were chosen, which is the order their offers come in.
 * Offers that have run out are left out here, every time, so an app left open over Sunday
 * night does not go on showing last week's while it asks for this week's.
 */
function read(key: string): Deal[] {
  if (!key) return EMPTY;
  const day = today();
  const cached = snapshots.get(key);
  if (cached?.from === byStore && cached.day === day) return cached.deals;
  const deals = key.split(",").flatMap((id) => (byStore[id]?.deals ?? []).filter((d) => d.validTo >= day));
  // The same offers as before are the same array, so nothing redraws for a refresh that changed nothing.
  const same = cached && cached.deals.length === deals.length && cached.deals.every((d, i) => d === deals[i]);
  const next = { from: byStore, day, deals: same ? cached.deals : deals.length > 0 ? deals : EMPTY };
  snapshots.set(key, next);
  return next.deals;
}

const onVisibility = (listener: () => void) => {
  document.addEventListener("visibilitychange", listener);
  return () => document.removeEventListener("visibilitychange", listener);
};

/**
 * Today in Sweden, read again whenever the app comes back into view, so an app left open
 * over midnight moves on to the new day (and on Monday, the new week). Null while the page
 * is rendered on the server, where no offers are shown anyway.
 */
export function useToday(): string | null {
  return useSyncExternalStore(onVisibility, today, () => null);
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
