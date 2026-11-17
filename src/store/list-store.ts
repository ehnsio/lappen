"use client";

import { useSyncExternalStore } from "react";
import { applyOp, emptyList, type ListState, type Op } from "@/core/ops";

/**
 * One list, kept on this device. For now the whole state lives in
 * localStorage; the server sync replaces the persistence, not this interface.
 */
export interface ListStore {
  get(): ListState;
  subscribe(listener: () => void): () => void;
  dispatch(...ops: Op[]): void;
}

const key = (slug: string) => `lappen:list:${slug}`;

function read(slug: string): ListState {
  try {
    const raw = localStorage.getItem(key(slug));
    if (raw) return { ...emptyList(), ...(JSON.parse(raw) as Partial<ListState>) };
  } catch {
    // Unreadable or blocked storage: start from an empty list.
  }
  return emptyList();
}

function create(slug: string): ListStore {
  let state = read(slug);
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());

  // Another tab on this device changed the list.
  window.addEventListener("storage", (e) => {
    if (e.key !== key(slug)) return;
    state = read(slug);
    emit();
  });

  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispatch(...ops) {
      if (ops.length === 0) return;
      state = ops.reduce(applyOp, state);
      try {
        localStorage.setItem(key(slug), JSON.stringify(state));
      } catch {
        // Storage full or blocked: keep working in memory.
      }
      emit();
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

/** The list's state, or null while rendering on the server and during hydration. */
export function useListState(slug: string): ListState | null {
  return useSyncExternalStore(
    typeof window === "undefined" ? noop : listStore(slug).subscribe,
    () => listStore(slug).get(),
    () => null,
  );
}
