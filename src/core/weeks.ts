/**
 * Offer weeks as the stores count them: Monday to Sunday, in Sweden. Dates are ISO days,
 * "2026-12-07", as the offers give them.
 *
 * The app shows two weeks. "Now" is every offer running today. "Next" is every offer that
 * starts next week, published early by some chains; an offer already running that goes on
 * into next week belongs to now only, so next week shows what is new. An offer that starts
 * later this week (Lidl's "från torsdag") is neither until its day comes.
 */
export type OfferWeek = "now" | "next";

const SWEDISH_DAY = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm" });

/** Today's date in Sweden, as the stores count it. */
export const stockholmDate = (now = new Date()): string => SWEDISH_DAY.format(now);

/** The day `days` after (or before) an ISO day. */
export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The Monday of the week a day is in. */
export function mondayOf(iso: string): string {
  const weekday = (new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7; // Monday 0 … Sunday 6
  return addDays(iso, -weekday);
}

/** Next week's first and last day, seen from `today`. */
export function nextWeek(today: string): { from: string; to: string } {
  const from = addDays(mondayOf(today), 7);
  return { from, to: addDays(from, 6) };
}

/** Which of the two weeks an offer is shown in, or null for neither. */
export function weekOf(deal: { validFrom?: string | null; validTo: string }, today: string): OfferWeek | null {
  if (deal.validTo < today) return null;
  const from = deal.validFrom ?? today;
  if (from <= today) return "now";
  const next = nextWeek(today);
  return from >= next.from && from <= next.to ? "next" : null;
}

/** Offers parted into the two weeks; the rest are left out. */
export function splitWeeks<T extends { validFrom?: string | null; validTo: string }>(
  deals: readonly T[],
  today: string,
): Record<OfferWeek, T[]> {
  const weeks: Record<OfferWeek, T[]> = { now: [], next: [] };
  for (const d of deals) {
    const week = weekOf(d, today);
    if (week) weeks[week].push(d);
  }
  return weeks;
}

/**
 * Which part of a store's offers an imported offer replaces: "now" for offers already
 * running, otherwise the Monday of the week it starts. An import replaces the parts it
 * brings and leaves the others, so a Sunday fetch of next week's offers keeps the
 * offers still running on Sunday, and Monday's fetch of this week's keeps next week's.
 */
export const importPart = (validFrom: string, today: string): string => (validFrom <= today ? "now" : mondayOf(validFrom));

const WEEKDAYS = ["sön", "mån", "tis", "ons", "tors", "fre", "lör"];

/** "mån 14/12": a day named the way the app writes it. */
export function dayName(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`;
}
