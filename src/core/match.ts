import type { DepartmentId } from "./departments";
import { fold, tokenize } from "./text";

export interface Product {
  key: string;
  name: string;
  cat: DepartmentId;
  /** Synonyms and inflections, folded. May contain two-word phrases. */
  words: string[];
}

/** How the match was found. "stavning" and "sammansatt" are guesses the UI may flag. */
export type MatchHow = "exakt" | "böjning" | "sammansatt" | "stavning";

export interface Match {
  key: string;
  score: number;
  how: MatchHow;
  /** The part of the free text that matched. */
  word: string;
  /** The register word it matched: "kvarg", "riven ost". Two texts with the same term mean the same thing. */
  term: string;
  /**
   * The text names no kind at all, only the general thing: "Bröd", "Kaffe 450 g". Not
   * "Orientaliskt bröd", where another word says which, and not "Kycklinglår", which is
   * itself a kind of kyckling.
   */
  anyKind: boolean;
}

export interface Matcher {
  match(text: string): Match | null;
  product(key: string): Product | undefined;
}

/**
 * Edit distance where a missing, extra or wrong letter counts as one, and so
 * do two letters swapped ("kvrag" for "kvarg"): the slips people make typing
 * on a phone. Short-circuited to 9 when the lengths differ by more than two.
 */
export function lev(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let before: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(
        prev[j] + 1,
        row[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j], before[j - 2] + 1);
      }
    }
    before = prev;
    prev = row;
  }
  return prev[b.length];
}

/**
 * Loose text search: every word of the query must be found in the text, as
 * part of a word or as the start of one with a typo ("kycklnig" finds
 * "Kycklingfilé", "yogurt" finds "Yoghurt").
 */
export function fuzzyIncludes(query: string, text: string): boolean {
  const words = fold(text).split(/[^a-zåäö0-9]+/).filter(Boolean);
  return fold(query)
    .split(/[^a-zåäö0-9]+/)
    .filter(Boolean)
    .every((q) =>
      words.some((w) => {
        if (w.includes(q)) return true;
        if (q.length < 4) return false;
        const allowed = q.length >= 8 ? 2 : 1;
        // Compare with the start of the word, so a typo is forgiven while still typing.
        return [q.length - 1, q.length, q.length + 1].some((n) => lev(q, w.slice(0, n)) <= allowed);
      }),
    );
}

/**
 * Filler words in a shopping note. They are never matched on their own, so
 * "present till mormor" is not read as a misspelt "dill".
 */
const STOPWORDS = new Set(
  "till för och med om det den en ett inte eller som på av är var vi du jag ni har ska kan men så bara gärna helst typ ca st pkt kg gram liter burk burkar paket påse flaska bitar stor stora liten små lite mycket ny nya finns extra".split(
    " ",
  ),
);

/** Each word further into the text counts a little less: "Avokado till tacos" is avocado. */
const POSITION_PENALTY = 3;

/** Words that say how much, not what: an offer on "Bröd 4-pack" is still an offer on any bread. */
const AMOUNT_WORDS = new Set("pack ml cl dl gr hg eko ekologisk ekologiska svensk svenska färsk färska".split(" "));

/**
 * The kind of thing a text is about, as exactly as the text says it. A compound the
 * register does not list keeps its own word: "vörtbröd" is matched as a bread, but it is
 * still vörtbröd and not any bread. Otherwise it is the register's word, which also
 * straightens out typos and inflections.
 */
const kindOf = (m: Match) => (m.how === "sammansatt" ? m.word : m.term);

/**
 * Whether an offer is worth showing on the thing someone wants. Sharing a register
 * product is not enough: kvarg and yoghurt sit together for the sake of the department,
 * but an offer on one is not an offer on the other. The words must be the same, or one
 * the general form of the other ("ost" and "hushållsost", "rågbröd" and any bread).
 *
 * This is generous on purpose: an offer on another bread, shown on rye bread, costs a
 * glance; an offer that is missed costs money. `sameKind` says which of them are spot on.
 */
export function sameThing(wanted: Match | null, offered: Match | null): boolean {
  if (!wanted || !offered || wanted.key !== offered.key) return false;
  return wanted.term.includes(offered.term) || offered.term.includes(wanted.term);
}

/**
 * Whether an offer is on the very kind someone wrote: what puts it ahead of the other
 * offers `sameThing` lets through. Someone who wrote the general word gets every kind of
 * it: "bröd" gets vörtbröd and rågbröd. Someone who wrote a kind gets that kind:
 * "rågbröd" gets rågbröd, not vörtbröd. An offer that names no kind at all ("Bröd",
 * "Kaffe 450 g") can be any of them, so it counts; one that names another kind
 * ("Orientaliskt bröd"), or a wider kind than the one wanted ("Kycklinglår" for
 * kycklinglårfilé), does not.
 */
export function sameKind(wanted: Match | null, offered: Match | null): boolean {
  if (!wanted || !offered || wanted.key !== offered.key) return false;
  const want = kindOf(wanted);
  const offer = kindOf(offered);
  if (offer.includes(want)) return true;
  return offered.anyKind && want.includes(offer);
}

export function createMatcher(products: readonly Product[]): Matcher {
  const byKey = new Map<string, Product>();
  const singles: { word: string; key: string }[] = [];
  const phrases: { word: string; key: string }[] = [];
  const exact = new Map<string, string>();
  const wordsOf = new Map<string, string[]>();

  for (const p of products) {
    byKey.set(p.key, p);
    wordsOf.set(p.key, p.words.map(fold));
    for (const raw of p.words) {
      const word = fold(raw);
      (word.includes(" ") ? phrases : singles).push({ word, key: p.key });
      if (!exact.has(word)) exact.set(word, p.key);
    }
  }

  // The same texts are matched again on every render, so remember the answers.
  const cache = new Map<string, Match | null>();
  function match(text: string): Match | null {
    const known = cache.get(text);
    if (known !== undefined) return known;
    if (cache.size > 5000) cache.clear();
    const found = find(text);
    cache.set(text, found);
    return found;
  }

  function find(text: string): Match | null {
    const tokens = tokenize(text);
    let best: Match | null = null;
    const consider = (key: string, score: number, how: MatchHow, word: string, term: string) => {
      if (!best || score > best.score) {
        const own = new Set(word.split(" "));
        const bare = tokens.every((t) => own.has(t) || STOPWORDS.has(t) || AMOUNT_WORDS.has(t));
        // General: no other word for the same product is part of this one, as "kyckling" is of "kycklinglår".
        const general = how !== "sammansatt" && !(wordsOf.get(key) ?? []).some((w) => w !== term && term.includes(w));
        best = { key, score, how, word, term, anyKind: bare && general };
      }
    };

    tokens.forEach((t, pos) => {
      const penalty = pos * POSITION_PENALTY;

      const next = tokens[pos + 1];
      if (next) {
        const phrase = `${t} ${next}`;
        const hit = exact.get(phrase);
        if (hit) consider(hit, 110 - penalty, "exakt", phrase, phrase);
        else
          for (const { word, key } of phrases) {
            if (lev(phrase, word) <= 2) consider(key, 105 - penalty, "stavning", phrase, word);
          }
        // Two words that are one word in the register, in either order: "färs kyckling"
        // and "kyckling färs" are kycklingfärs, not mince of any sort.
        for (const joined of [next + t, t + next]) {
          const whole = exact.get(joined);
          if (whole) consider(whole, 108 - penalty, "exakt", phrase, joined);
        }
      }

      if (STOPWORDS.has(t)) return;
      const hit = exact.get(t);
      if (hit) {
        consider(hit, 100 - penalty, "exakt", t, t);
        return;
      }
      for (const { word, key } of singles) {
        if (
          t.length >= 4 &&
          (t.startsWith(word) || word.startsWith(t)) &&
          Math.abs(t.length - word.length) <= 3
        ) {
          consider(key, 85 - penalty, "böjning", t, word);
        } else if (word.length >= 4) {
          const d = lev(t, word);
          // Four-letter words are one typo away from each other too often (salt/saft).
          if (d === 1 && word.length >= 5) consider(key, 70 - penalty, "stavning", t, word);
          else if (t.length > word.length + 1 && t.endsWith(word))
            // Swedish compounds carry their meaning last: "vaniljglass" is a glass.
            consider(key, 60 - penalty, "sammansatt", t, word);
          else if (d === 2 && word.length >= 8) consider(key, 55 - penalty, "stavning", t, word);
        }
      }
    });

    return best;
  }

  return { match, product: (key) => byKey.get(key) };
}
