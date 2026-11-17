/**
 * Shows how saved offer responses match the register, for growing it.
 *
 *   pnpm register:review Willys=offers.json            every offer and the product it matched
 *   pnpm register:review Willys=offers.json --unmatched  only the titles the register does not know
 *
 * "~" marks a match that was a guess (inflection, compound or typo): those are
 * the ones worth reading for mistakes.
 */
import { readFileSync } from "node:fs";
import { matcher } from "@/core/register";
import { CHAINS, type Chain } from "@/core/types";
import { parseOffers } from "@/scraper/axfood";

const args = process.argv.slice(2);
const onlyUnmatched = args.includes("--unmatched");
const seen = new Set<string>();
const lines: string[] = [];

for (const arg of args.filter((a) => !a.startsWith("--"))) {
  const [chain, file] = arg.split("=");
  if (!(CHAINS as readonly string[]).includes(chain) || !file) throw new Error(`Expected Chain=file.json, got "${arg}"`);
  for (const offer of parseOffers(chain as Chain, JSON.parse(readFileSync(file, "utf8")))) {
    if (seen.has(offer.title)) continue;
    seen.add(offer.title);
    const match = matcher.match(offer.title);
    const product = match && matcher.product(match.key);
    if (!product) {
      if (onlyUnmatched) lines.push(`${offer.title}  (${[offer.brand, offer.volume, offer.description].filter(Boolean).join(" · ")})`);
    } else if (!onlyUnmatched) {
      lines.push(`${match.how === "exakt" ? " " : "~"} ${offer.title}  →  ${product.name} [${match.term}] (${product.cat})`);
    }
  }
}

console.log(lines.sort((a, b) => a.localeCompare(b, "sv")).join("\n"));
console.log(`\n${lines.length} of ${seen.size} titles`);
