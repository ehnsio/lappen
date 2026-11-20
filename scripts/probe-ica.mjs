// Temporary test: does ICA's shop answer a plain request from where Lappen's jobs run?
// Nothing is disguised: one request as the price lookup would make it, and one page
// opened in a browser as it is, the way the offers import opens ICA's pages.
import { chromium } from "@playwright/test";

const url = "https://handlaprivatkund.ica.se/stores/1004229/search?q=kvarg";
const flat = (text) => text.replace(/\s+/g, " ");

/** The first object in a JSON answer that names a kvarg: what one product looks like. */
function sample(value, depth = 0) {
  if (!value || typeof value !== "object" || depth > 8) return null;
  if (!Array.isArray(value) && Object.values(value).some((v) => typeof v === "string" && /kvarg/i.test(v) && v.length < 80)) return value;
  for (const v of Object.values(value)) {
    const found = sample(v, depth + 1);
    if (found) return found;
  }
  return null;
}

try {
  const res = await fetch(url, {
    headers: { accept: "text/html,application/json", "user-agent": "Mozilla/5.0 (compatible; price-lookup)" },
    signal: AbortSignal.timeout(20_000),
  });
  const body = await res.text();
  console.log(`PLAIN REQUEST: HTTP ${res.status}, ${body.length} bytes, server=${res.headers.get("server")}, x-cache=${res.headers.get("x-cache")}`);
  console.log(`  starts: ${flat(body).slice(0, 200)}`);
  console.log(`  mentions kvarg: ${/kvarg/i.test(body)}; has kr/kg: ${/kr\s*\/\s*kg/i.test(body)}`);
} catch (e) {
  console.log(`PLAIN REQUEST failed: ${e instanceof Error ? e.message : e}`);
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ locale: "sv-SE" });
  const answers = [];
  page.on("response", async (r) => {
    if (!(r.headers()["content-type"] ?? "").includes("json")) return;
    let text = "";
    try {
      text = await r.text();
    } catch {
      // The answer was gone before it could be read.
    }
    answers.push({ url: r.url().slice(0, 170), status: r.status(), text });
  });
  const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 });
  console.log(`BROWSER: HTTP ${res?.status()}, title: ${await page.title()}`);
  await page.waitForTimeout(8_000);
  const text = flat(await page.evaluate(() => document.body.innerText));
  console.log(`  page starts: ${text.slice(0, 300)}`);
  console.log(`  page mentions kvarg: ${/kvarg/i.test(text)}; shows kr/kg: ${/kr\s*\/\s*kg/i.test(text)}`);
  const at = text.search(/kr\s*\/\s*kg/i);
  if (at > 0) console.log(`  around a price: ...${text.slice(Math.max(0, at - 200), at + 60)}...`);
  console.log(`  json answers: ${answers.length}`);
  for (const a of answers.filter((x) => /kvarg/i.test(x.text)).slice(0, 4)) {
    console.log(`  json with kvarg: ${a.status} ${a.url} (${a.text.length} bytes)`);
    try {
      console.log(`    one product: ${JSON.stringify(sample(JSON.parse(a.text))).slice(0, 1200)}`);
    } catch {
      console.log("    not readable as JSON");
    }
  }
} catch (e) {
  console.log(`BROWSER failed: ${e instanceof Error ? e.message.split("\n")[0] : e}`);
} finally {
  await browser.close();
}
