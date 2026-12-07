/**
 * Fetches this week's offers and stores them as deals, in place of last week's.
 *
 *   pnpm deals:import Willys                 fetch and store (needs DATABASE_URL)
 *   pnpm deals:import Willys WillysHemma Lidl   several; a name is written without spaces
 *   pnpm deals:import Willys --dry-run       fetch and report, store nothing
 *   pnpm deals:import Willys=offers.json     read a saved response instead of fetching
 *   pnpm deals:import Willys --local         store in the local development database
 *                                            (stop `pnpm dev` first: it owns those files)
 *   pnpm deals:import ICA                    every ICA store, one page each: about two hours
 *   pnpm deals:import ICA --limit=5          only the first five stores
 *   pnpm deals:import ICA --only=ica-kvantum-kungsholmen-1004599
 *   pnpm deals:import Coop                   every Coop store, one page each: about two hours
 *   pnpm deals:import Coop --limit=5         only the first five stores
 *   pnpm deals:import Coop --only=coop-finn-malmgren
 *   pnpm deals:import Hemköp                 every Hemköp store, one request each: about 35 minutes
 *   pnpm deals:import Hemköp --limit=5       only the first five stores
 *   pnpm deals:import Hemköp --only=4129     by Hemköp's number for the store
 *   pnpm deals:import Willys ICA --skip-fresh   leave out what was already fetched this week
 *                                            (a chain, or an ICA, Coop or Hemköp store), so a
 *                                            second scheduled run only makes up what is missing
 *   pnpm deals:import Willys Hemköp Coop --next-week
 *                                            look for next week's offers: see below
 *
 * Willys and Hemköp: their robots.txt asks for visits between 04:00 and 08:45 UTC and ten
 * seconds between requests. The weekly workflow runs inside that window. This script makes
 * one request per Willys chain, waiting between chains, and one per Hemköp store, waiting
 * between stores: Hemköp's stores have local offers of their own.
 *
 * ICA and Coop: each store has its own offers page, and the pages are opened in a browser
 * (`pnpm exec playwright install chromium` once), with a pause between stores.
 *
 * --next-week, run every morning from Wednesday to Sunday: some chains publish next week's
 * offers days ahead, and nobody knows which day. A chain followed as a whole is fetched
 * every time: it is a request or a few. Reading every Hemköp or Coop store takes from half
 * an hour to two hours, so until next week has been found for the chain, only a few stores
 * read this week are looked at. When one of them has next week's offers, every store is
 * read, and the following mornings read only the stores not read since that day: a run
 * that broke off is made up, and nothing is read twice. ICA is never read for next week:
 * its page does not say when an offer starts.
 */
import { readFile } from "node:fs/promises";
import { config } from "dotenv";
import { CHAIN_STORES, CHAINS, type Chain } from "@/core/types";
import type { Db } from "@/db";
import { HEMKOP_STORES_URL, hemkopOffersUrl, offersUrl, parseHemkopStores, parseOffers } from "@/scraper/axfood";
import { ICA_SITEMAP, icaOffersUrl, icaStorePaths, isIcaStoreUnpublished, parseIcaOffers, parseIcaStore } from "@/scraper/ica";
import { COOP_STORES_PAGE, coopStoreUrl, isCoopOffers, isCoopStoreList, parseCoopOffers, parseCoopStores } from "@/scraper/coop";
import { LIDL_HOME, lidlOfferPages, parseLidlOffers } from "@/scraper/lidl";
import {
  fetchedThisWeek,
  clearDeals,
  importDeals,
  pathsFetchedThisWeek,
  saveStore,
  stockholmDate,
  storesForNextWeek,
  tallyUnmatched,
} from "@/server/deals";

config({ path: ".env.local", quiet: true });

const CRAWL_DELAY_MS = 10_000;
/** Between two ICA stores. */
const ICA_DELAY_MS = 5_000;
/** This many stores in a row failing means ICA is not answering: stop instead of knocking 1,300 times. */
const ICA_GIVE_UP_AFTER = 15;
/** Between two Coop stores. */
const COOP_DELAY_MS = 5_000;
/** How long a Coop store's page gets to ask for its offers. Those that have any ask within a few seconds. */
const COOP_OFFERS_WAIT_MS = 12_000;

const args = process.argv.slice(2);
const flags = new Map(
  args.filter((a) => a.startsWith("--")).map((a) => {
    const [name, value = ""] = a.split("=");
    return [name, value] as const;
  }),
);
const targets = args
  .filter((a) => !a.startsWith("--"))
  .map((a) => {
    const [name, file] = a.split("=");
    const chain = CHAINS.find((c) => c.replace(/\s/g, "") === name);
    if (!chain) throw new Error(`Unknown chain "${name}". Known: ${CHAINS.map((c) => c.replace(/\s/g, "")).join(", ")}`);
    return { chain, file };
  });
const dryRun = flags.has("--dry-run");
const skipFresh = flags.has("--skip-fresh");
const nextWeekRun = flags.has("--next-week");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "Mozilla/5.0 (compatible; weekly-offers-import)" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function load(chain: Chain, file?: string): Promise<unknown> {
  if (file) return JSON.parse(await readFile(file, "utf8"));
  try {
    return await getJson(offersUrl(chain));
  } catch (e) {
    throw new Error(`${chain}: ${e instanceof Error ? e.message : e}`);
  }
}

/** Lidl: the front page says which offer pages this week has; each is then fetched, unhurried. */
async function lidlOffers() {
  const page = async (url: string) => {
    const res = await fetch(url, { headers: { accept: "text/html", "user-agent": "Mozilla/5.0 (compatible; weekly-offers-import)" } });
    if (!res.ok) throw new Error(`Lidl: HTTP ${res.status} for ${url}`);
    return res.text();
  };
  const pages = lidlOfferPages(await page(LIDL_HOME), stockholmDate());
  if (pages.length === 0) throw new Error("Lidl: no offer pages found on the front page");
  const offers = [];
  for (const p of pages) {
    await wait(CRAWL_DELAY_MS);
    const found = parseLidlOffers(await page(p.url), p);
    console.log(`  Lidl, ${p.name}: ${found.length} offers`);
    offers.push(...found);
  }
  return offers;
}

/** A chain followed as a whole: its offers are the same in every store, or one store stands for all of them. */
async function importChain(db: Db | null, chain: Chain, file?: string) {
  const store = CHAIN_STORES.find((s) => s.chain === chain);
  if (!store) throw new Error(`${chain} is not followed as a whole chain.`);
  const offers = chain === "Lidl" ? await lidlOffers() : parseOffers(chain, await load(chain, file));
  // In a dry run there is no database; importDeals does not touch it when write is false.
  const summary = await importDeals(db!, store.id, offers, { write: !dryRun });
  if (!dryRun) await tallyUnmatched(db!, summary.unmatchedTitles);
  console.log(
    `${chain}: ${summary.offers} offers, ${summary.matched} matched to the register, ${summary.nextWeek} start next week${dryRun ? " (dry run, nothing stored)" : ""}`,
  );
  if (summary.unmatchedTitles.length > 0) console.log(`  not in the register: ${summary.unmatchedTitles.join(" · ")}`);
}

/**
 * Every Hemköp store's offers, one request per store, ten seconds apart as Hemköp's
 * robots.txt asks. The store list is the one the site's own store picker reads. A store
 * without offers on the web is left as it was; a store that fails keeps the offers it had.
 * `file` is one store's saved offers, for trying the parser: stored under `--only`'s number.
 */
async function importHemkop(db: Db | null, file?: string) {
  const unmatchedTitles = new Set<string>();
  let read = 0;
  let offersTotal = 0;
  let nextWeekTotal = 0;
  let matched = 0;
  let without = 0;
  let failed = 0;

  if (file) {
    const offers = parseOffers("Hemköp", JSON.parse(await readFile(file, "utf8")));
    const id = `hemkop-${flags.get("--only") || "saved"}`;
    const summary = await importDeals(db!, id, offers, { write: !dryRun });
    if (!dryRun) await tallyUnmatched(db!, summary.unmatchedTitles);
    console.log(`Hemköp, ${id}: ${summary.offers} offers, ${summary.matched} matched to the register, ${summary.nextWeek} start next week`);
    return;
  }

  let stores = parseHemkopStores(await getJson(HEMKOP_STORES_URL));
  if (stores.length === 0) throw new Error("Hemköp: no stores in the store list");
  const only = flags.get("--only")?.split(",").filter(Boolean);
  if (only) stores = stores.filter((s) => only.includes(s.path));
  let leftOut = 0;

  /** Reads one store's offers and stores them; answers how many start next week. */
  const readStore = async (store: (typeof stores)[number], i: number, of: number): Promise<number> => {
    await wait(CRAWL_DELAY_MS);
    const offers = parseOffers("Hemköp", await getJson(hemkopOffersUrl(store.path)));
    if (offers.length === 0) {
      without++;
      if (of <= 20) console.log(`  ${i + 1}/${of} ${store.name}: no offers this week`);
      return 0;
    }
    const summary = await importDeals(db!, store.id, offers, { write: !dryRun, allowEmpty: true });
    if (!dryRun) await saveStore(db!, store);
    read++;
    offersTotal += summary.offers;
    nextWeekTotal += summary.nextWeek;
    matched += summary.matched;
    summary.unmatchedTitles.forEach((t) => unmatchedTitles.add(t));
    if (of <= 20 || (i + 1) % 50 === 0) console.log(`  ${i + 1}/${of} ${store.name}: ${summary.offers} offers, ${summary.nextWeek} next week`);
    return summary.nextWeek;
  };

  if (nextWeekRun) {
    const probe = (store: (typeof stores)[number]) =>
      readStore(store, 0, 1).catch((e) => {
        failed++;
        console.error(`  ${store.name} (${store.path}): ${e instanceof Error ? e.message.split("\n")[0] : e}`);
        return 0;
      });
    const toRead = await storesForNextWeek(db, "Hemköp", stores, probe);
    if (!toRead) return;
    leftOut = stores.length - toRead.length;
    stores = toRead;
  } else if (skipFresh && db) {
    const fresh = await pathsFetchedThisWeek(db, "Hemköp");
    const before = stores.length;
    stores = stores.filter((s) => !fresh.has(s.path));
    leftOut = before - stores.length;
    console.log(`Hemköp: ${leftOut} stores already read this week, left out`);
  }
  const limit = Number(flags.get("--limit") || 0);
  if (limit > 0) stores = stores.slice(0, limit);
  console.log(`Hemköp: ${stores.length} stores to read`);

  let inARow = 0;
  for (const [i, store] of stores.entries()) {
    try {
      await readStore(store, i, stores.length);
      inARow = 0;
    } catch (e) {
      failed++;
      console.error(`  ${store.name} (${store.path}): ${e instanceof Error ? e.message.split("\n")[0] : e}`);
      if (++inARow >= ICA_GIVE_UP_AFTER) throw new Error(`Hemköp: ${inARow} stores in a row failed, giving up`);
    }
  }

  if (!dryRun) {
    await tallyUnmatched(db!, unmatchedTitles);
    // Hemköp used to be one stand-in store under the id "hemkop": its offers are no store's.
    if (read > 0) await clearDeals(db!, "hemkop");
  }
  console.log(
    `Hemköp: ${read} stores, ${offersTotal} offers, ${matched} matched to the register, ${nextWeekTotal} start next week, ${without} stores without offers this week, ${failed} failed${dryRun ? " (dry run, nothing stored)" : ""}`,
  );
  // When this week's stores were read already, the ones left are those that had no offers: none again is believable.
  if (read === 0 && stores.length > 0 && leftOut === 0) throw new Error("Hemköp: no store had any offers, which is not believable");
  if (failed > Math.max(3, read / 10)) throw new Error("Hemköp: too many stores failed");
}

/**
 * Every ICA store's offers page, one after the other. The pages are opened in a browser,
 * as it is: nothing is done to make it look like something else. The offers are data in
 * the page itself, so nothing but the page is fetched. A store that fails keeps the
 * offers it had. `file` is the saved data of one page, for trying the parser.
 */
async function importIca(db: Db | null, file?: string) {
  if (nextWeekRun) {
    console.log("ICA: not read for next week: its page does not say when an offer starts");
    return;
  }
  const today = stockholmDate();
  // ICA's page does not say when an offer starts (see parseIcaOffers): read on a Sunday,
  // next week's offers would pass for this week's. ICA is read from Monday.
  if (!file && !dryRun && new Date(`${today}T12:00:00Z`).getUTCDay() === 0) {
    console.log("ICA: not read on a Sunday, when next week's offers could pass for this week's");
    return;
  }
  const unmatchedTitles = new Set<string>();
  let stores = 0;
  let offersTotal = 0;
  let nextWeekTotal = 0;
  let matched = 0;
  let unpublished = 0;
  let failed = 0;

  const store = async (data: unknown, path: string) => {
    const info = parseIcaStore(data, path);
    if (!info) throw new Error("the page does not say which store it is");
    const offers = parseIcaOffers(data, today);
    const summary = await importDeals(db!, info.id, offers, { write: !dryRun, allowEmpty: true });
    if (!dryRun) await saveStore(db!, info);
    stores++;
    offersTotal += summary.offers;
    nextWeekTotal += summary.nextWeek;
    matched += summary.matched;
    summary.unmatchedTitles.forEach((t) => unmatchedTitles.add(t));
    return `${info.name}, ${info.city ?? "?"}: ${summary.offers} offers`;
  };

  if (file) {
    const data: unknown = JSON.parse(await readFile(file, "utf8"));
    const account = (data as { headerStore?: { activeStore?: { accountNumber?: string } } }).headerStore?.activeStore?.accountNumber;
    console.log(`ICA: ${await store(data, `saved-${account}`)}`);
  } else {
    const { chromium } = await import("@playwright/test");
    // CHROME_PATH: a Chromium that is already installed, instead of Playwright's own.
    const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
    try {
      const page = await browser.newPage({ locale: "sv-SE" });
      let wanted = "";
      await page.route("**/*", (route) => (route.request().url() === wanted ? route.continue() : route.abort()));
      const open = async (url: string) => {
        wanted = url;
        const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 });
        if (!res?.ok()) throw new Error(`HTTP ${res?.status()}`);
        return res;
      };

      let paths = flags.get("--only")?.split(",").filter(Boolean) ?? icaStorePaths(await (await open(ICA_SITEMAP)).text());
      if (paths.length === 0) throw new Error("ICA: no stores found in the sitemap");
      if (skipFresh && db) {
        const fresh = await pathsFetchedThisWeek(db, "ICA");
        const before = paths.length;
        paths = paths.filter((p) => !fresh.has(p));
        console.log(`ICA: ${before - paths.length} stores already read this week, left out`);
      }
      const limit = Number(flags.get("--limit") || 0);
      if (limit > 0) paths = paths.slice(0, limit);
      console.log(`ICA: ${paths.length} stores to read`);

      let inARow = 0;
      for (const [i, path] of paths.entries()) {
        await wait(ICA_DELAY_MS);
        try {
          await open(icaOffersUrl(path));
          const data = await page.evaluate(() => (window as unknown as { __INITIAL_DATA__?: unknown }).__INITIAL_DATA__ ?? null);
          inARow = 0;
          // Listed by ICA, but not open: nothing to read, and not a fault.
          if (isIcaStoreUnpublished(data, path)) {
            unpublished++;
            if (paths.length <= 20) console.log(`  ${i + 1}/${paths.length} ${path}: ICA publishes nothing for this store`);
            continue;
          }
          const line = await store(data, path);
          if (paths.length <= 20 || (i + 1) % 50 === 0) console.log(`  ${i + 1}/${paths.length} ${line}`);
        } catch (e) {
          failed++;
          console.error(`  ${path}: ${e instanceof Error ? e.message.split("\n")[0] : e}`);
          if (++inARow >= ICA_GIVE_UP_AFTER) throw new Error(`ICA: ${inARow} stores in a row failed, giving up`);
        }
      }
    } finally {
      await browser.close();
    }
  }

  if (!dryRun) await tallyUnmatched(db!, unmatchedTitles);
  console.log(
    `ICA: ${stores} stores, ${offersTotal} offers, ${matched} matched to the register, ${nextWeekTotal} start next week, ${unpublished} stores ICA publishes nothing for, ${failed} failed${dryRun ? " (dry run, nothing stored)" : ""}`,
  );
  // A few stores without a working page is normal; many is a broken import.
  if (failed > Math.max(3, stores / 10)) throw new Error("ICA: too many stores failed");
}

/**
 * Every Coop store's page, one after the other, in a browser as it is. A store's page
 * asks Coop for the store's offers; that answer is what is read. Pictures and fonts are
 * not fetched. A store whose page asks for no offers has none on the web, and is left as
 * it was; a store that fails keeps the offers it had.
 */
async function importCoop(db: Db | null) {
  const unmatchedTitles = new Set<string>();
  let read = 0;
  let offersTotal = 0;
  let nextWeekTotal = 0;
  let matched = 0;
  let without = 0;
  let failed = 0;
  let toRead = 0;
  let leftOut = 0;

  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  try {
    const page = await browser.newPage({ locale: "sv-SE" });
    await page.route("**/*", (route) =>
      ["image", "font", "media"].includes(route.request().resourceType()) ? route.abort() : route.continue(),
    );

    const list = page.waitForResponse((r) => isCoopStoreList(r.url()) && r.ok(), { timeout: 45_000 });
    await page.goto(COOP_STORES_PAGE, { waitUntil: "domcontentloaded", timeout: 45_000 });
    let stores = parseCoopStores(await (await list).json());
    if (stores.length === 0) throw new Error("Coop: no stores in the store list");
    const only = flags.get("--only")?.split(",").filter(Boolean);
    if (only) stores = stores.filter((s) => only.some((o) => s.path.includes(`/${o}/`)));
    /** Reads one store's offers and stores them; answers how many start next week. */
    const readStore = async (store: (typeof stores)[number], i: number, of: number): Promise<number> => {
      await wait(COOP_DELAY_MS);
      const ledger = store.id.replace("coop-", "");
      const asked = page
        .waitForResponse((r) => isCoopOffers(r.url()) && r.url().includes(`/${ledger}?`), { timeout: COOP_OFFERS_WAIT_MS })
        .catch(() => null);
      const res = await page.goto(coopStoreUrl(store.path), { waitUntil: "domcontentloaded", timeout: 45_000 });
      // Coop's list has a few entries whose page is gone: a store that is no more.
      const gone = res?.status() === 404;
      if (!res?.ok() && !gone) throw new Error(`HTTP ${res?.status()}`);
      const answer = gone ? null : await asked;
      if (answer && !answer.ok()) throw new Error(`offers: HTTP ${answer.status()}`);
      const offers = answer ? parseCoopOffers(await answer.json()) : [];
      // No offers this week, on a page that asks for none or gets an empty answer: nothing
      // to store, and not a fault. What the store had before runs out by its own dates.
      if (offers.length === 0) {
        without++;
        if (of <= 20) console.log(`  ${i + 1}/${of} ${store.name}, ${store.city ?? "?"}: ${gone ? "its page is gone" : "no offers this week"}`);
        return 0;
      }
      const summary = await importDeals(db!, store.id, offers, { write: !dryRun, allowEmpty: true });
      if (!dryRun) await saveStore(db!, store);
      read++;
      offersTotal += summary.offers;
      nextWeekTotal += summary.nextWeek;
      matched += summary.matched;
      summary.unmatchedTitles.forEach((t) => unmatchedTitles.add(t));
      if (of <= 20 || (i + 1) % 50 === 0) {
        console.log(`  ${i + 1}/${of} ${store.name}, ${store.city ?? "?"}: ${summary.offers} offers, ${summary.nextWeek} next week`);
      }
      return summary.nextWeek;
    };

    if (nextWeekRun) {
      const probe = (store: (typeof stores)[number]) =>
        readStore(store, 0, 1).catch((e) => {
          failed++;
          console.error(`  ${store.path}: ${e instanceof Error ? e.message.split("\n")[0] : e}`);
          return 0;
        });
      const found = await storesForNextWeek(db, "Coop", stores, probe);
      if (!found) return;
      leftOut = stores.length - found.length;
      stores = found;
    } else if (skipFresh && db) {
      const fresh = await pathsFetchedThisWeek(db, "Coop");
      const before = stores.length;
      stores = stores.filter((s) => !fresh.has(s.path));
      leftOut = before - stores.length;
      console.log(`Coop: ${leftOut} stores already read this week, left out`);
    }
    const limit = Number(flags.get("--limit") || 0);
    if (limit > 0) stores = stores.slice(0, limit);
    console.log(`Coop: ${stores.length} stores to read`);
    toRead = stores.length;

    let inARow = 0;
    for (const [i, store] of stores.entries()) {
      try {
        await readStore(store, i, stores.length);
        inARow = 0;
      } catch (e) {
        failed++;
        console.error(`  ${store.path}: ${e instanceof Error ? e.message.split("\n")[0] : e}`);
        if (++inARow >= ICA_GIVE_UP_AFTER) throw new Error(`Coop: ${inARow} stores in a row failed, giving up`);
      }
    }
  } finally {
    await browser.close();
  }

  if (!dryRun) await tallyUnmatched(db!, unmatchedTitles);
  console.log(
    `Coop: ${read} stores, ${offersTotal} offers, ${matched} matched to the register, ${nextWeekTotal} start next week, ${without} stores without offers this week, ${failed} failed${dryRun ? " (dry run, nothing stored)" : ""}`,
  );
  // When this week's stores were read already, the ones left are those that had no offers: none again is believable.
  if (read === 0 && toRead > 0 && leftOut === 0) throw new Error("Coop: no store had any offers, which is not believable");
  if (failed > Math.max(3, read / 10)) throw new Error("Coop: too many stores failed");
}

async function main() {
  if (targets.length === 0) throw new Error("Name at least one chain, e.g. `pnpm deals:import Willys`.");
  if (!dryRun && !process.env.DATABASE_URL && !flags.has("--local")) {
    throw new Error("DATABASE_URL is not set. Use --dry-run to only report, or --local for the development database.");
  }
  const { db } = await import("@/db");
  const database = dryRun ? null : await db();
  let failed = false;
  let fetched = 0;

  for (const { chain, file } of targets) {
    const whole = CHAIN_STORES.find((s) => s.chain === chain);
    if (skipFresh && database && whole && !file && (await fetchedThisWeek(database, whole.id))) {
      console.log(`${chain}: already fetched this week, left out`);
      continue;
    }
    if (fetched++ > 0 && !file && chain !== "ICA" && chain !== "Coop" && chain !== "Hemköp") await wait(CRAWL_DELAY_MS);
    try {
      if (chain === "Coop") await importCoop(database);
      else if (chain === "ICA") await importIca(database, file);
      else if (chain === "Hemköp") await importHemkop(database, file);
      else await importChain(database, chain, file);
    } catch (e) {
      failed = true;
      console.error(e instanceof Error ? e.message : e);
    }
  }
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
