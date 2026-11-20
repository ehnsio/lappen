"use client";

import { useSyncExternalStore } from "react";
import { track } from "./track";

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

/**
 * Lists left or deleted during this visit. The list's screen can still be
 * alive for a moment after that, and must not put the list straight back.
 * Opening the link again is a new page load, which starts this over.
 */
const left = new Set<string>();

/** Remember a list on this device, most recently opened first. */
export function rememberList(list: KnownList) {
  if (left.has(list.slug)) return;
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
  left.add(slug);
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

/**
 * Whether the next visit to the home page should show the list chooser rather
 * than jump to the last list. It is set by the links inside the app and lives
 * only in memory, so loading or refreshing the home page always goes to the list.
 */
let chooserAsked = false;
const setChooser = (asked: boolean) => {
  if (chooserAsked === asked) return;
  chooserAsked = asked;
  listeners.forEach((l) => l());
};
/** Called by the links inside the app that lead to the chooser. */
export const askForChooser = () => setChooser(true);
/** Called when a list opens: the request has been used. */
export const chooserDone = () => setChooser(false);

/**
 * Whether the chooser was asked for. A hook rather than a value read once:
 * Next keeps the home page alive in the background between visits, so it has
 * to hear about a request made after it was first shown.
 */
export function useChooserAsked(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => chooserAsked,
    () => false,
  );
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

/** One-time tips shown in place the first time they are relevant. */
export type HintId = "swipe" | "share" | "stores";

const HINTS_KEY = "lappen:hints";
/** Stored in place of single ids when the person asked for no tips at all. */
const NO_HINTS = "none";

function readHints(): string {
  try {
    return localStorage.getItem(HINTS_KEY) ?? "";
  } catch {
    return "";
  }
}

function writeHints(value: string) {
  try {
    localStorage.setItem(HINTS_KEY, value);
  } catch {
    return;
  }
  listeners.forEach((l) => l());
}

/** The tips this device has not seen the end of yet. Empty on the server and when tips are skipped. */
export function useOpenHints(): ReadonlySet<HintId> {
  // "-" stands for "not known yet", so nothing flashes before the device's own answer is read.
  const raw = useSyncExternalStore(subscribe, readHints, () => "-");
  if (raw === "-" || raw === NO_HINTS) return new Set();
  const seen = raw.split(",");
  return new Set((["swipe", "share", "stores"] as const).filter((id) => !seen.includes(id)));
}

/** The person did what the tip says, or closed it: do not show it again. */
export function dismissHint(id: HintId) {
  const raw = readHints();
  if (raw === NO_HINTS || raw.split(",").includes(id)) return;
  writeHints(raw ? `${raw},${id}` : id);
  track("hint_dismissed", { hint: id });
}

/** Skip every tip, also the ones not shown yet. */
export const skipHints = () => {
  writeHints(NO_HINTS);
  track("hints_skipped");
};

const INTRO_KEY = "lappen:intro";

function readIntroSeen(): boolean {
  try {
    return localStorage.getItem(INTRO_KEY) !== null;
  } catch {
    // Storage blocked: it could never be remembered as seen, so do not show it on every visit.
    return true;
  }
}

/** Whether this device has been through, or skipped, the introduction. True until the device's answer is known. */
export function useIntroSeen(): boolean {
  return useSyncExternalStore(subscribe, readIntroSeen, () => true);
}

export function introDone() {
  try {
    localStorage.setItem(INTRO_KEY, "1");
  } catch {
    return;
  }
  listeners.forEach((l) => l());
}

const UNIT_PRICE_KEY = "lappen:unit-price";

function readUnitPrice(): boolean {
  try {
    return localStorage.getItem(UNIT_PRICE_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Whether this device wants to see what offers cost per kilo or litre. Off until asked
 * for: most people read the offer as the store writes it, and one more number on every
 * row is in the way for them. It belongs to the person, so it holds for every list.
 */
export function useShowUnitPrice(): boolean {
  return useSyncExternalStore(subscribe, readUnitPrice, () => false);
}

export function setShowUnitPrice(on: boolean) {
  try {
    if (on) localStorage.setItem(UNIT_PRICE_KEY, "1");
    else localStorage.removeItem(UNIT_PRICE_KEY);
  } catch {
    return;
  }
  listeners.forEach((l) => l());
  track("unit_price_shown", { on });
}
