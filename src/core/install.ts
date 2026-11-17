import { SLUG_PATTERN } from "./sync";

/**
 * What an installed app needs to start where the browser left off. On iPhone
 * an app on the home screen has its own storage and knows nothing the browser
 * knew, so this travels in the address the installed app opens with.
 */
export interface Carried {
  /** The person's name on this device, if given. */
  name: string;
  /** Their lists, most recently opened first. */
  lists: { slug: string; name: string }[];
}

const MAX_LISTS = 20;
const MAX_LENGTH = 4000;

export function encodeCarried(carried: Carried): string {
  return JSON.stringify({
    n: carried.name.slice(0, 30),
    l: carried.lists.slice(0, MAX_LISTS).map((l) => [l.slug, l.name.slice(0, 30)]),
  });
}

/** Reads what `encodeCarried` wrote. Anything malformed gives null: this text comes from an address. */
export function decodeCarried(text: string | null): Carried | null {
  if (!text || text.length > MAX_LENGTH) return null;
  try {
    const raw = JSON.parse(text) as { n?: unknown; l?: unknown };
    if (!Array.isArray(raw.l)) return null;
    const lists = raw.l
      .filter((e): e is [string, string] => Array.isArray(e) && typeof e[0] === "string" && typeof e[1] === "string")
      .filter(([slug]) => SLUG_PATTERN.test(slug))
      .slice(0, MAX_LISTS)
      .map(([slug, name]) => ({ slug, name: name.slice(0, 30) || "Lista" }));
    return { name: typeof raw.n === "string" ? raw.n.slice(0, 30) : "", lists };
  } catch {
    return null;
  }
}

/** The address an installed app starts at. Without anything to carry it is just the home page. */
export function startUrl(text: string | null): string {
  const carried = decodeCarried(text);
  if (!carried || (carried.lists.length === 0 && !carried.name)) return "/";
  return `/?med=${encodeURIComponent(encodeCarried(carried))}`;
}
