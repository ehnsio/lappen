"use client";

import { useSyncExternalStore } from "react";

/** Things only this device knows: which lists it has opened. */
export interface KnownList {
  slug: string;
  name: string;
}

const LISTS_KEY = "lappen:lists";
const listeners = new Set<() => void>();
let cache: { raw: string | null; lists: KnownList[] } = { raw: null, lists: [] };

function readLists(): KnownList[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(LISTS_KEY);
  } catch {
    // Storage blocked: behave as if no lists are known.
  }
  if (raw !== cache.raw) {
    let lists: KnownList[] = [];
    try {
      lists = raw ? (JSON.parse(raw) as KnownList[]) : [];
    } catch {
      // Corrupt value: start over.
    }
    cache = { raw, lists };
  }
  return cache.lists;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

const EMPTY: KnownList[] = [];

export function useKnownLists(): KnownList[] {
  return useSyncExternalStore(subscribe, readLists, () => EMPTY);
}

/** Remember a list on this device, most recently opened first. */
export function rememberList(list: KnownList) {
  const next = [list, ...readLists().filter((l) => l.slug !== list.slug)];
  try {
    localStorage.setItem(LISTS_KEY, JSON.stringify(next));
  } catch {
    return;
  }
  listeners.forEach((l) => l());
}

/** Stop listing a list on this device. */
export function forgetList(slug: string) {
  try {
    localStorage.setItem(LISTS_KEY, JSON.stringify(readLists().filter((l) => l.slug !== slug)));
  } catch {
    return;
  }
  listeners.forEach((l) => l());
}

const NAME_KEY = "lappen:name";

function readName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

/** The name this device signs check-offs with. Empty until the person has said who they are. */
export function useDeviceName(): string {
  return useSyncExternalStore(subscribe, readName, () => "");
}

export function setDeviceName(name: string) {
  try {
    localStorage.setItem(NAME_KEY, name.trim().slice(0, 30));
  } catch {
    return;
  }
  listeners.forEach((l) => l());
}

const DEVICE_KEY = "lappen:device";

/** A random id for this device, made once. It is how a list tells its members apart without accounts. */
export function deviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) localStorage.setItem(DEVICE_KEY, (id = crypto.randomUUID()));
    return id;
  } catch {
    return "unknown-device";
  }
}

const ALPHABET = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

/** The secret part of a list URL: 22 random characters, about 130 bits. */
export function newSlug(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(22));
  // 62 does not divide 256 evenly; the tiny bias is irrelevant at this length.
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

export function newId(): string {
  return crypto.randomUUID();
}
