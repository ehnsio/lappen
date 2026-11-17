/**
 * Fetches this week's offers and stores them as deals.
 *
 *   pnpm deals:import Willys                 fetch and store (needs DATABASE_URL)
 *   pnpm deals:import Willys --dry-run       fetch and report, store nothing
 *   pnpm deals:import Willys=offers.json     read a saved response instead of fetching
 *   pnpm deals:import Willys --local         store in the local development database
 *                                            (stop `pnpm dev` first: it owns those files)
 *
 * The stores' robots.txt asks for visits between 04:00 and 08:45 UTC and ten
 * seconds between requests. The weekly workflow runs inside that window; this
 * script makes one request per chain and waits between chains.
 */
import { readFile } from "node:fs/promises";
import { config } from "dotenv";
import { CHAINS, type Chain } from "@/core/types";
import { offersUrl, parseOffers } from "@/scraper/axfood";
import { importDeals } from "@/server/deals";

config({ path: ".env.local", quiet: true });

const CRAWL_DELAY_MS = 10_000;
const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const targets = args
  .filter((a) => !a.startsWith("--"))
  .map((a) => {
    const [chain, file] = a.split("=");
    if (!(CHAINS as readonly string[]).includes(chain)) throw new Error(`Unknown chain "${chain}". Known: ${CHAINS.join(", ")}`);
    return { chain: chain as Chain, file };
  });

async function load(chain: Chain, file?: string): Promise<unknown> {
  if (file) return JSON.parse(await readFile(file, "utf8"));
  const res = await fetch(offersUrl(chain), {
    headers: { accept: "application/json", "user-agent": "Mozilla/5.0 (compatible; weekly-offers-import)" },
  });
  if (!res.ok) throw new Error(`${chain}: HTTP ${res.status}`);
  return res.json();
}

async function main() {
  if (targets.length === 0) throw new Error("Name at least one chain, e.g. `pnpm deals:import Willys`.");
  const dryRun = flags.has("--dry-run");
  if (!dryRun && !process.env.DATABASE_URL && !flags.has("--local")) {
    throw new Error("DATABASE_URL is not set. Use --dry-run to only report, or --local for the development database.");
  }
  const { db } = await import("@/db");
  const database = dryRun ? null : await db();
  let failed = false;

  for (const [i, { chain, file }] of targets.entries()) {
    if (i > 0 && !file) await new Promise((r) => setTimeout(r, CRAWL_DELAY_MS));
    try {
      const offers = parseOffers(chain, await load(chain, file));
      // In a dry run there is no database; importDeals does not touch it when write is false.
      const summary = await importDeals(database!, chain, offers, !dryRun);
      console.log(
        `${chain}: ${summary.offers} offers, ${summary.matched} matched to the register${dryRun ? " (dry run, nothing stored)" : ""}`,
      );
      if (summary.unmatchedTitles.length > 0) console.log(`  not in the register: ${summary.unmatchedTitles.join(" · ")}`);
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
