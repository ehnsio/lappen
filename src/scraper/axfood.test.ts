import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { createLocal, type Db } from "@/db";
import { deals, unmatched } from "@/db/schema";
import { currentDeals, importDeals, productKeyFor, stockholmDate } from "@/server/deals";
import { formatOffer, offersUrl, parseOffers } from "./axfood";

const fixture = (name: string): unknown => JSON.parse(readFileSync(`src/scraper/fixtures/${name}`, "utf8"));
const willys = () => parseOffers("Willys", fixture("willys-offers.json"));
const hemkop = () => parseOffers("Hemköp", fixture("hemkop-offers.json"));

describe("formatOffer", () => {
  it.each([
    ["69,90/st ", "69,90 kr/st"],
    ["109/kg", "109 kr/kg"],
    ["2 för 89,00", "2 för 89 kr"],
    ["Välj & blanda! 2 för 50,00", "2 för 50 kr"],
    ["Välj & blanda! 3 för 30,00 +pant", "3 för 30 kr +pant"],
    ["59,90/st  +pant", "59,90 kr/st +pant"],
    ["2 för 129 kr", "2 för 129 kr"],
    ["69,95 kr/kg", "69,95 kr/kg"],
  ])("%j → %j", (label, expected) => {
    expect(formatOffer(label)).toBe(expected);
  });
});

describe("parseOffers", () => {
  it("reads Willys offers", () => {
    const offers = willys();
    expect(offers).toHaveLength(10);
    expect(offers.find((o) => o.title === "Svensk nötfärs")).toEqual({
      chain: "Willys",
      title: "Svensk nötfärs",
      brand: "Garant",
      volume: "500g",
      offer: "69,90 kr/st",
      validFrom: "2026-11-16",
      validTo: "2026-11-18",
      memberOnly: true,
      image: "https://assets.axfood.se/image/upload/f_auto,t_200/07340045504167_C1N1_s02",
      description: "Sverige • 12% • Gäller endast 16-18 november",
      comparePrice: "139,80 kr/kg",
      regularPrice: "78,90 kr/st",
      save: "Spara 9 kr",
      limit: "Max 3 köp",
    });
    expect(offers.find((o) => o.title === "Potatis 900g")).toMatchObject({ volume: null, memberOnly: false });
  });

  it("reads Hemköp offers", () => {
    const offers = hemkop();
    expect(offers).toHaveLength(10);
    expect(offers.find((o) => o.title === "Kaffe")).toMatchObject({
      brand: "Zoégas",
      offer: "2 för 129 kr",
      validFrom: "2026-11-16",
      validTo: "2026-11-22",
      memberOnly: true,
      description: "flera sorter, malet, gäller ej ekologiskt",
      comparePrice: "129–143,33 kr/kg",
      regularPrice: "89 kr/st",
      limit: "Max 1 köp",
    });
  });

  it("only keeps pictures from the stores' own image servers", () => {
    const doc = (url: string) => ({
      results: [
        {
          name: "Kaffe",
          image: { url },
          potentialPromotions: [{ cartLabel: "10 kr/st", startDate: "16/11-2026", endDate: "22/11-2026" }],
        },
      ],
    });
    expect(parseOffers("Willys", doc("https://assets.axfood.se/image/upload/x"))[0].image).toBe("https://assets.axfood.se/image/upload/x");
    expect(parseOffers("Willys", doc("https://evil.example/x.png"))[0].image).toBeNull();
    expect(parseOffers("Willys", doc("javascript:alert(1)"))[0].image).toBeNull();
  });

  it("fails loudly when the response has another shape", () => {
    expect(() => parseOffers("Willys", { error: "nope" })).toThrow(/unexpected response/);
  });

  it("builds the request for a chain's reference store", () => {
    expect(offersUrl("Hemköp")).toBe(
      "https://www.hemkop.se/search/campaigns/offline?q=4127&type=PERSONAL_GENERAL&page=0&size=500",
    );
    expect(() => offersUrl("ICA")).toThrow();
  });
});

describe("matching offers to the register", () => {
  it.each([
    ["Svensk nötfärs", "farsk"],
    ["Hushållsost", "ost"],
    ["Potatis 900g", "potatis"],
    ["Krossade tomater", "krossade"],
    ["Kaffe", "kaffe"],
    ["Färsk laxfilé", "lax"],
    ["Läsk 4-pack", "lask"],
  ])("%s → %s", (title, key) => {
    expect(productKeyFor({ title })).toBe(key);
  });
});

describe("importDeals", () => {
  let db: Db;
  beforeAll(async () => {
    db = await createLocal();
  });

  it("stores a chain's offers and serves the ones valid today", async () => {
    const summary = await importDeals(db, "Willys", willys());
    expect(summary).toMatchObject({ chain: "Willys", offers: 10 });
    expect(summary.matched + summary.unmatchedTitles.length).toBeGreaterThanOrEqual(10 - 2);

    const midweek = await currentDeals(db, "2026-11-17");
    expect(midweek).toHaveLength(10);
    expect(midweek.find((d) => d.title === "Svensk nötfärs")).toMatchObject({
      productKey: "farsk",
      offer: "69,90 kr/st",
      limit: "Max 3 köp",
      save: "Spara 9 kr",
      validFrom: "2026-11-16",
    });
    // The mince offer ends on the 18th.
    expect((await currentDeals(db, "2026-11-20")).some((d) => d.title === "Svensk nötfärs")).toBe(false);
    expect(await currentDeals(db, "2027-01-10")).toEqual([]);
  });

  it("shows only what a chain's latest import lists, without touching other chains", async () => {
    await importDeals(db, "Hemköp", hemkop());
    await importDeals(db, "Willys", willys().slice(0, 3));
    const all = await currentDeals(db, "2026-11-17");
    expect(all.filter((d) => d.chain === "Willys")).toHaveLength(3);
    expect(all.filter((d) => d.chain === "Hemköp")).toHaveLength(10);
  });

  it("keeps earlier offers as history instead of deleting them", async () => {
    const stored = (await db.select().from(deals)).filter((d) => d.chain === "Willys");
    expect(stored).toHaveLength(10);
    // The seven that the latest import dropped are still there, just no longer current.
    const latest = Math.max(...stored.map((d) => d.lastSeenAt.getTime()));
    expect(stored.filter((d) => d.lastSeenAt.getTime() < latest)).toHaveLength(7);
  });

  it("does not store an offer twice when it is still running the next week", async () => {
    const fresh = await createLocal();
    await importDeals(fresh, "Willys", willys());
    await importDeals(fresh, "Willys", willys());
    expect(await fresh.select().from(deals)).toHaveLength(10);
    expect(await currentDeals(fresh, "2026-11-17")).toHaveLength(10);
  });

  it("keeps the stored deals when a fetch comes back empty", async () => {
    await expect(importDeals(db, "Willys", [])).rejects.toThrow(/no offers/);
    expect((await currentDeals(db, "2026-11-17")).filter((d) => d.chain === "Willys")).toHaveLength(3);
  });

  it("tallies offer titles the register does not know", async () => {
    const unknown = { ...willys()[0], title: "Tomtebloss 10-pack" };
    await importDeals(db, "Lidl", [unknown]);
    const rows = (await db.select().from(unmatched)).filter((r) => r.source === "offer");
    expect(rows.map((r) => r.sampleText)).toContain("Tomtebloss 10-pack");
  });

  it("stores nothing in a dry run", async () => {
    const fresh = await createLocal();
    const summary = await importDeals(fresh, "Willys", willys(), false);
    expect(summary.offers).toBe(10);
    expect(await currentDeals(fresh, "2026-11-17")).toEqual([]);
  });
});

describe("stockholmDate", () => {
  it("uses Swedish time, not UTC", () => {
    expect(stockholmDate(new Date("2026-11-16T23:30:00Z"))).toBe("2026-11-17");
  });
});
