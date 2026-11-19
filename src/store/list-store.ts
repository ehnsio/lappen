"use client";

import { useCallback, useSyncExternalStore } from "react";
import { storesOf, type ListState, type Op } from "@/core/ops";
import { CHAIN_STORES } from "@/core/types";
import { withPending, type Batch, type SyncRequest, type SyncResponse } from "@/core/sync";
import { forgetFilters } from "./filters";

/**
 * "synced": the server has everything. "pending": changes are on their way.
 * "offline": the last attempt failed; changes wait on this device.
 * "deleted": someone deleted the list for everyone.
 * "loading": a link opened for the first time; the server has not answered yet.
 * "missing": there is no list on this link.
 */
export type SyncStatus = "synced" | "pending" | "offline" | "deleted" | "loading" | "missing";

export interface ListSnapshot {
  state: ListState;
  status: SyncStatus;
}

export interface ListStore {
  get(): ListSnapshot;
  subscribe(listener: () => void): () => void;
  /** Apply changes at once on this device and queue them for the server. */
  dispatch(...ops: Op[]): void;
  /** Start a new list on this link, with its name as the first change. */
  create(name: string): void;
  /** Delete the list for everyone. Resolves false if the server could not be reached. */
  deleteForEveryone(): Promise<boolean>;
  /** Drop this device's copy and stop syncing. */
  forget(): void;
}

/** What is kept on the device between visits. */
interface Stored {
  /** The list as the server last confirmed it. Null before the first contact. */
  base: ListState | null;
  version: number;
  /** Changes made here that the server has not confirmed yet. */
  outbox: Batch[];
  /** The list was made on this device and the server has not confirmed it yet. */
  create?: boolean;
}

const key = (slug: string) => `lappen:list:${slug}`;
const newId = () => crypto.randomUUID();

/**
 * How often an open, visible list asks the server for news. It slows down the
 * longer nothing happens: every 4 s at first, every 20 s after about a minute,
 * and once a minute after about ten. Any change, here or from the server, and
 * coming back to the tab, start it from the top again.
 */
const POLL_MS = 4000;
const IDLE_POLL_MS = 20_000;
const LONG_IDLE_POLL_MS = 60_000;
/** Quiet polls before each slower step: ~1 minute at 4 s, then ~9 more minutes at 20 s. */
const IDLE_AFTER = 15;
const LONG_IDLE_AFTER = IDLE_AFTER + 27;
const SOON_MS = 150;

/** Ops that rebuild a list from a copy of it. */
function restoreOps(state: Partial<ListState>): Op[] {
  return [
    ...(state.name ? [{ type: "setName", name: state.name } as Op] : []),
    // A fresh list follows the whole chains: drop the ones this list had left, then add its own.
    ...(state.chains || state.stores
      ? [
          ...CHAIN_STORES.map((store): Op => ({ type: "setStore", store, on: false })),
          ...storesOf(state as ListState).map((store): Op => ({ type: "setStore", store, on: true })),
        ]
      : []),
    ...(state.tags ?? []).map((tag): Op => ({ type: "putTag", tag })),
    { type: "putItems", items: state.items ?? [] },
    ...Object.entries(state.learned ?? {}).map(([text, cat]): Op => ({ type: "learn", text, cat })),
  ];
}

function read(slug: string): Stored {
  try {
    const raw = localStorage.getItem(key(slug));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Stored> & Partial<ListState>;
      if (Array.isArray(parsed.outbox)) {
        return {
          base: parsed.base ?? null,
          version: parsed.version ?? 0,
          outbox: parsed.outbox,
          ...(parsed.create === true && { create: true }),
        };
      }
      // A list saved before syncing existed: send its contents to the server as one change.
      if (Array.isArray(parsed.items)) {
        return { base: null, version: 0, outbox: [{ id: newId(), ops: restoreOps(parsed) }], create: true };
      }
    }
  } catch {
    // Unreadable or blocked storage: start from nothing and let the server fill it in.
  }
  return { base: null, version: 0, outbox: [] };
}

function create(slug: string): ListStore {
  let stored = read(slug);
  let failed = false;
  let deleted = false;
  let missing = false;
  let snapshot: ListSnapshot;
  const listeners = new Set<() => void>();

  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight = false;
  let quietPolls = 0;

  const refresh = () => {
    const status: SyncStatus = deleted
      ? "deleted"
      : missing
        ? "missing"
        : failed
          ? "offline"
          : !stored.base && !stored.create
            ? "loading"
            : stored.outbox.length > 0
              ? "pending"
              : "synced";
    snapshot = { state: withPending(stored.base, stored.outbox), status };
    listeners.forEach((l) => l());
  };
  const persist = () => {
    try {
      localStorage.setItem(key(slug), JSON.stringify(stored));
    } catch {
      // Storage full or blocked: keep working in memory.
    }
  };

  const schedule = (ms: number) => {
    clearTimeout(timer);
    if (deleted || listeners.size === 0) return;
    timer = setTimeout(sync, ms);
  };
  const scheduleNext = () =>
    schedule(quietPolls >= LONG_IDLE_AFTER ? LONG_IDLE_POLL_MS : quietPolls >= IDLE_AFTER ? IDLE_POLL_MS : POLL_MS);

  async function sync() {
    if (inFlight || deleted) return;
    // Nothing to send and nobody looking: wait until the tab is visible again.
    if (document.hidden && stored.outbox.length === 0) return;
    inFlight = true;
    const sent = stored.outbox;
    const body: SyncRequest = { since: stored.version, batches: sent, ...(stored.create && { create: true }) };
    try {
      const res = await fetch(`/api/l/${slug}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const sentIds = new Set(sent.map((b) => b.id));
      if (res.ok) {
        const data = (await res.json()) as SyncResponse;
        if (data.deleted) {
          deleted = true;
          clearTimeout(timer);
        } else {
          missing = false;
          const changed = data.state !== undefined || sent.length > 0 || !!stored.create;
          quietPolls = changed ? 0 : quietPolls + 1;
          stored = {
            base: data.state ?? stored.base,
            version: data.version,
            // Keep what was added while the request was on its way.
            outbox: stored.outbox.filter((b) => !sentIds.has(b.id)),
          };
          if (changed) persist();
        }
        failed = false;
      } else if (res.status === 404 && stored.base && !stored.create) {
        // The server confirmed this list once and no longer has it (a reset database, say).
        // Hand it back what this device has, ahead of the changes it just refused.
        stored = {
          base: stored.base,
          version: 0,
          outbox: [{ id: newId(), ops: restoreOps(stored.base) }, ...stored.outbox],
          create: true,
        };
        persist();
        failed = false;
      } else if (res.status === 404) {
        // Nothing on this link, here or on the server: leave no trace of the visit.
        missing = true;
        stored = { base: null, version: 0, outbox: [] };
        try {
          localStorage.removeItem(key(slug));
        } catch {
          // Nothing to remove.
        }
        failed = false;
      } else if (res.status >= 400 && res.status < 500) {
        // The server will never accept these changes; holding on to them would block everything after.
        stored = { ...stored, outbox: stored.outbox.filter((b) => !sentIds.has(b.id)) };
        persist();
        failed = false;
      } else failed = true;
    } catch {
      failed = true;
    }
    inFlight = false;
    refresh();
    // A missing list is only asked about again when the tab or the connection comes back.
    if (missing) return;
    if (stored.outbox.length > 0 && !failed) schedule(SOON_MS);
    else scheduleNext();
  }

  const syncNow = () => {
    quietPolls = 0;
    schedule(0);
  };
  const onVisible = () => {
    if (!document.hidden) syncNow();
  };
  // Another tab on this device changed or synced the list.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== key(slug) || e.newValue === null) return;
    stored = read(slug);
    refresh();
  };

  refresh();

  return {
    get: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) {
        window.addEventListener("online", syncNow);
        window.addEventListener("storage", onStorage);
        document.addEventListener("visibilitychange", onVisible);
        syncNow();
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        clearTimeout(timer);
        window.removeEventListener("online", syncNow);
        window.removeEventListener("storage", onStorage);
        document.removeEventListener("visibilitychange", onVisible);
      };
    },
    dispatch(...ops) {
      if (ops.length === 0 || deleted || missing) return;
      stored = { ...stored, outbox: [...stored.outbox, { id: newId(), ops }] };
      persist();
      refresh();
      quietPolls = 0;
      schedule(SOON_MS);
    },
    create(name) {
      stored = { ...stored, create: true };
      this.dispatch({ type: "setName", name });
    },
    async deleteForEveryone() {
      try {
        const res = await fetch(`/api/l/${slug}`, { method: "DELETE" });
        return res.ok;
      } catch {
        return false;
      }
    },
    forget() {
      deleted = true;
      clearTimeout(timer);
      stores.delete(slug);
      try {
        localStorage.removeItem(key(slug));
      } catch {
        // Nothing to remove.
      }
      forgetFilters(slug);
    },
  };
}

const stores = new Map<string, ListStore>();

export function listStore(slug: string): ListStore {
  let store = stores.get(slug);
  if (!store) stores.set(slug, (store = create(slug)));
  return store;
}

const noop = () => () => {};

/** The list as this device sees it, or null while rendering on the server and during hydration. */
export function useListSnapshot(slug: string): ListSnapshot | null {
  // The same function for as long as the list is the same: React subscribes again whenever it
  // is handed a new one, and a store that gets its first listener syncs at once. A new function
  // on every render made each answer from the server ask the next question straight away.
  const subscribe = useCallback((l: () => void) => listStore(slug).subscribe(l), [slug]);
  return useSyncExternalStore(
    typeof window === "undefined" ? noop : subscribe,
    () => listStore(slug).get(),
    () => null,
  );
}
