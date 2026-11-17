"use client";

import { useSyncExternalStore } from "react";
import type { Deal } from "@/core/types";

/**
 * This week's deals, the same for everyone. Kept on the device so they are
 * there in the store without reception, and refreshed at most once an hour.
 */
// Bump the version when the shape of a deal changes, so devices drop what they saved before.
const KEY = "lappen:deals:v2";
const OLD_KEYS = ["lappen:deals"];
const MAX_AGE_MS = 60 * 60 * 1000;
const EMPTY_RETRY_MS = 60 * 1000;
const EMPTY: Deal[] = [];

let deals: Deal[] = EMPTY;
let fetchedAt = 0;
let started = false;
let loading = false;
const listeners = new Set<() => void>();

async function refresh() {
  // An empty answer may just mean the weekly import has not run yet: ask again soon.
  const maxAge = deals.length > 0 ? MAX_AGE_MS : EMPTY_RETRY_MS;
  if (loading || Date.now() - fetchedAt < maxAge) return;
  loading = true;
  try {
    const res = await fetch("/api/deals");
    if (res.ok) {
      const data = (await res.json()) as { deals: Deal[] };
      deals = data.deals;
      fetchedAt = Date.now();
      try {
        localStorage.setItem(KEY, JSON.stringify({ at: fetchedAt, deals }));
      } catch {
        // Storage full or blocked: the deals still show for this visit.
      }
      listeners.forEach((l) => l());
    }
  } catch {
    // Offline: keep showing what the device has.
  }
  loading = false;
}

function start() {
  if (started) return;
  started = true;
  try {
    OLD_KEYS.forEach((k) => localStorage.removeItem(k));
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as { at: number; deals: Deal[] } | null;
    if (saved && Array.isArray(saved.deals)) {
      // Offers that ran out since they were saved are dropped; the rest are good until the next refresh.
      const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm" }).format(new Date());
      deals = saved.deals.filter((d) => d.validTo >= today);
      fetchedAt = saved.at;
    }
  } catch {
    // Nothing saved, or unreadable.
  }
  void refresh();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  start();
  const onVisible = () => {
    if (!document.hidden) void refresh();
  };
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    listeners.delete(listener);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

export function useDeals(): Deal[] {
  return useSyncExternalStore(
    subscribe,
    () => deals,
    () => EMPTY,
  );
}
