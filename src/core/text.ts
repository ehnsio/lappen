export type Priority = 1 | 2 | 3;

const DAY_STARTS_AT_HOUR = 4;
const stockholm = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm" });

/**
 * The shopping day a moment belongs to, as "2026-11-17". A day runs from
 * 04:00 to 04:00 Swedish time, so a late-evening trip is not split in two.
 */
export function shoppingDay(at: string | Date): string {
  return stockholm.format(new Date(new Date(at).getTime() - DAY_STARTS_AT_HOUR * 3600_000));
}

export interface ParsedText {
  /** The text as written, trimmed, without the "!" marker, first letter upper-cased. */
  text: string;
  /** 1 = Behövs nu, 2 = Normal. Free text can only raise priority, never set "Kan vänta". */
  prio: Priority;
}

/** "mjölk!" or "!mjölk" → { text: "Mjölk", prio: 1 }. */
export function parseText(raw: string): ParsedText {
  let t = (raw ?? "").trim();
  let prio: Priority = 2;
  if (/!\s*$/.test(t) || /^!/.test(t)) {
    prio = 1;
    t = t.replace(/^!+\s*/, "").replace(/\s*!+\s*$/, "");
  }
  return { text: t.charAt(0).toUpperCase() + t.slice(1), prio };
}

/**
 * Lower-cases and removes accents, but keeps å, ä and ö, which are separate
 * letters in Swedish ("crème" → "creme", "filé" → "file", "kött" stays "kött").
 */
export function fold(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^åäö]/g, (ch) => ch.normalize("NFD").replace(/[̀-ͯ]/g, ""));
}

/** Stable key for a free text: used for learned departments and purchase history. */
export function norm(text: string): string {
  return fold(text)
    .replace(/[^a-zåäö ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Words of a free text that are worth matching: letters only, at least two characters. */
export function tokenize(text: string): string[] {
  return fold(text)
    .replace(/[^a-zåäö\s-]/g, " ")
    .split(/[\s-]+/)
    .filter((t) => t.length > 1);
}
