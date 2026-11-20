"use client";

/**
 * Usage events, sent to Amplitude: which features are used, and how. This is the only
 * place that talks to Amplitude, and every event the app sends is listed below.
 *
 * What is never sent: the list's link (it is the list's password), names of lists or
 * people, and anything typed: items, dishes, searches. A list is told apart by a hash
 * of its link, a device by an id Amplitude makes for itself. That is why the events are
 * typed: a property is a choice, a count or yes/no, never free text.
 *
 * Without NEXT_PUBLIC_AMPLITUDE_API_KEY nothing is loaded and nothing is sent.
 */
export interface Events {
  list_created: object;
  /** A list came up on the screen, once per visit to it. */
  list_opened: { members: number; open_items: number; dishes: number; stores: number };
  /** This device opened the list for the first time. `members_before` is 0 for the one who made it. */
  list_joined: { members_before: number };
  list_shared: { via: "send" | "copy" };
  list_renamed: object;
  list_left: { for_everyone: boolean };
  /** The person said what they are called. */
  name_set: object;

  /** A sheet, dialog or tab was opened. */
  view_opened: {
    view:
      | "add"
      | "item"
      | "filter"
      | "new_dish"
      | "offers"
      | "offers_page"
      | "offer"
      | "prices"
      | "stores"
      | "lists"
      | "share"
      | "members"
      | "rename"
      | "name"
      | "intro"
      | "delete";
  };
  intro_closed: { slide: number; of: number; skipped: boolean };
  /** A tip went away: the person did what it says, or closed it. */
  hint_dismissed: { hint: "swipe" | "share" | "stores" };
  hints_skipped: object;

  item_added: { via: "typed" | "suggestion" | "offer"; now: boolean; for_dish: boolean; already: boolean };
  /** "Var i butiken finns …?" was shown, and how it ended. */
  department_asked: object;
  department_answered: { picked: boolean };
  items_checked: { via: "tap" | "swipe" | "all"; count: number };
  item_unchecked: { via: "tap" | "swipe" };
  item_removed: object;
  item_edited: { what: "text" | "priority" | "pinned" | "department" | "dish" };
  bought_cleared: { count: number };
  undo_used: { of: "toast" | "added" };

  dish_created: { for_item: boolean; with_date: boolean };
  dish_removed: object;
  filter_changed: { filter: "now" | "offers" | "dish" | "hide_dish" | "priority" | "all" | "reset"; on: boolean };

  offers_searched: object;
  offers_scope: { scope: string };
  /** The switch that shows what offers cost per kilo or litre. */
  unit_price_shown: { on: boolean };
  /** Offers that cost no less than the household usually pays were asked for all the same. */
  dearer_offers_shown: object;

  /** "Vårt pris" was noted for an item: typed, or picked from what a store's search found. */
  price_set: { via: "typed" | "store"; unit: "kg" | "l" | "st" | "other"; changed: boolean };
  price_removed: object;
  /** A store's own search was opened in the browser, to read a price that cannot be fetched. */
  store_search_opened: { chain: "ICA" | "Coop" };
  /** Shelf prices were asked for: in how many stores, and how many products came back. Never what was searched for. */
  prices_searched: { stores: number; found: number; failed: boolean };
  stores_searched: { by: "text" | "near"; found: number };
  store_changed: { chain: string; on: boolean };
}

const KEY = process.env.NEXT_PUBLIC_AMPLITUDE_API_KEY;

/**
 * Whether this visit is measured. Not in automated browsers: tests and scripted
 * visits to the live app are not people using it.
 */
export const TRACKING = !!KEY && typeof window !== "undefined" && !navigator.webdriver;

type Sdk = typeof import("@amplitude/analytics-browser");
let sdk: Promise<Sdk | null> | undefined;

/** Amplitude's code is fetched on the first event, so it costs nothing where it is not used. */
function load(): Promise<Sdk | null> {
  return (sdk ??= import("@amplitude/analytics-browser")
    .then(async (amplitude) => {
      await amplitude.init(KEY!, undefined, {
        // The project is in Amplitude's EU region. A key is only known in its own region:
        // sent to the other one, every event is refused as "Invalid API key".
        serverZone: process.env.NEXT_PUBLIC_AMPLITUDE_ZONE === "US" ? "US" : "EU",
        // Only the events below. Autocapture would send page addresses, and with them list links.
        autocapture: false,
        // Autocapture cannot be switched on from Amplitude's settings either.
        remoteConfig: { fetchRemoteConfig: false },
        // No cookies: the device id sits beside the app's own data.
        identityStorage: "localStorage",
        trackingOptions: { ipAddress: false },
      }).promise;
      return amplitude;
    })
    .catch(() => {
      // Not reachable, or blocked: try again at the next event.
      sdk = undefined;
      return null;
    }));
}

/** The list on screen, as a hash of its link: enough to tell lists apart, useless for opening one. */
let list: Promise<string | undefined> = Promise.resolve(undefined);

async function hash(slug: string): Promise<string | undefined> {
  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`lappen:${slug}`));
    return Array.from(new Uint8Array(digest).slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return undefined;
  }
}

/** Says which list the events that follow are about; null when no list is open. */
export function trackList(slug: string | null) {
  list = TRACKING && slug ? hash(slug) : Promise.resolve(undefined);
}

const installed = () => matchMedia("(display-mode: standalone)").matches;

/**
 * Record that something was done. Events made without a connection are kept on the
 * device by Amplitude's code and sent later, with the time they happened.
 */
export function track<E extends keyof Events>(name: E, ...[props]: object extends Events[E] ? [] : [Events[E]]) {
  if (!TRACKING) return;
  const time = Date.now();
  const offline = !navigator.onLine;
  const about = list;
  void Promise.all([load(), about]).then(([amplitude, listId]) => {
    amplitude?.track(name, { ...props, list: listId, offline, installed: installed() }, { time });
  });
}
