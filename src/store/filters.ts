"use client";

import type { Priority } from "@/core/text";
import { NO_FILTERS, type Filters } from "@/core/view";

/**
 * What a person has chosen to hide on a list, kept on the device so the list
 * looks the same the next time it is opened. Only the hiding is kept: looking
 * at one dish, "Behövs nu" or the offers is a way of viewing the list for the
 * moment, and a list that opened narrowed down to that would seem to be missing things.
 */
type Hidden = Pick<Filters, "hiddenTags" | "hiddenPrios">;

const key = (slug: string) => `lappen:filters:${slug}`;

export function readFilters(slug: string): Filters {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(key(slug));
    const saved = raw ? (JSON.parse(raw) as Partial<Hidden>) : null;
    if (!saved) return NO_FILTERS;
    return {
      ...NO_FILTERS,
      hiddenTags: Array.isArray(saved.hiddenTags) ? saved.hiddenTags.filter((t) => typeof t === "string") : [],
      hiddenPrios: Array.isArray(saved.hiddenPrios)
        ? saved.hiddenPrios.filter((p): p is Priority => p === 1 || p === 2 || p === 3)
        : [],
    };
  } catch {
    // Unreadable or blocked storage: show everything.
    return NO_FILTERS;
  }
}

export function saveFilters(slug: string, { hiddenTags, hiddenPrios }: Hidden) {
  try {
    if (hiddenTags.length === 0 && hiddenPrios.length === 0) localStorage.removeItem(key(slug));
    else localStorage.setItem(key(slug), JSON.stringify({ hiddenTags, hiddenPrios }));
  } catch {
    // Storage full or blocked: the choice lasts for this visit only.
  }
}

export function forgetFilters(slug: string) {
  try {
    localStorage.removeItem(key(slug));
  } catch {
    // Nothing to remove.
  }
}
