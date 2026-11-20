import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { createLocal, type Db } from "@/db";
import { deals, unmatched } from "@/db/schema";
import { currentDeals, findStores, importDeals, productKeyFor, saveStore, stockholmDate, tallyUnmatched } from "@/server/deals";
import { formatOffer, offersUrl, parseOffers, parseProducts, searchUrl } from "./axfood";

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
    expect(offersUrl("Willys Hemma")).toContain("https://www.willys.se/search/campaigns/offline?q=2853&");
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
  const shown = (store: string, day = "2026-11-17") => currentDeals(db, [store], day);

  it("stores a store's offers and serves the ones valid today", async () => {
    const summary = await importDeals(db, "willys", willys());
    expect(summary).toMatchObject({ storeId: "willys", offers: 10 });
    expect(summary.matched + summary.unmatchedTitles.length).toBeGreaterThanOrEqual(10 - 2);

    const midweek = await shown("willys");
    expect(midweek).toHaveLength(10);
    expect(midweek.find((d) => d.title === "Svensk nötfärs")).toMatchObject({
      storeId: "willys",
      chain: "Willys",
      productKey: "farsk",
      offer: "69,90 kr/st",
      limit: "Max 3 köp",
      save: "Spara 9 kr",
      validFrom: "2026-11-16",
    });
    // The mince offer ends on the 18th.
    expect((await shown("willys", "2026-11-20")).some((d) => d.title === "Svensk nötfärs")).toBe(false);
    expect(await shown("willys", "2027-01-10")).toEqual([]);
  });

  it("serves only the stores asked for", async () => {
    await importDeals(db, "hemkop", hemkop());
    expect(await shown("hemkop")).toHaveLength(10);
    expect(await currentDeals(db, ["willys", "hemkop"], "2026-11-17")).toHaveLength(20);
    expect(await currentDeals(db, [], "2026-11-17")).toEqual([]);
    expect(await shown("ica-1")).toEqual([]);
  });

  it("replaces what the store had, keeps no history, and leaves other stores alone", async () => {
    await importDeals(db, "willys", willys().slice(0, 3));
    expect(await shown("willys")).toHaveLength(3);
    expect(await shown("hemkop")).toHaveLength(10);
    expect((await db.select().from(deals)).filter((d) => d.storeId === "willys")).toHaveLength(3);
  });

  it("stores an offer once when the source lists it twice", async () => {
    await importDeals(db, "willys", [...willys(), ...willys()]);
    expect(await shown("willys")).toHaveLength(10);
  });

  it("keeps a chain's stored deals when a fetch comes back empty", async () => {
    await expect(importDeals(db, "willys", [])).rejects.toThrow(/no offers/);
    expect(await shown("willys")).toHaveLength(10);
  });

  it("lets a single store have no offers", async () => {
    await importDeals(db, "ica-1", willys().slice(0, 2));
    await importDeals(db, "ica-1", [], { allowEmpty: true });
    expect(await shown("ica-1")).toEqual([]);
  });

  it("tallies offer titles the register does not know, once each", async () => {
    await tallyUnmatched(db, ["Tomtebloss 10-pack", "tomtebloss 10-pack", "Glöggmugg"]);
    const rows = (await db.select().from(unmatched)).filter((r) => r.source === "offer");
    expect(rows.find((r) => r.sampleText === "Tomtebloss 10-pack")?.count).toBe(1);
    expect(rows.map((r) => r.sampleText)).toContain("Glöggmugg");
  });

  it("stores nothing in a dry run", async () => {
    const fresh = await createLocal();
    const summary = await importDeals(fresh, "willys", willys(), { write: false });
    expect(summary.offers).toBe(10);
    expect(await currentDeals(fresh, ["willys"], "2026-11-17")).toEqual([]);
  });
});

describe("findStores", () => {
  let db: Db;
  const store = (n: number, name: string, city: string, lat: number | null, lng: number | null, address = "Storgatan 1") => ({
    id: `ica-${n}`,
    chain: "ICA",
    name,
    address,
    zip: "11226",
    city,
    lat,
    lng,
    path: `x-${n}`,
  });
  beforeAll(async () => {
    db = await createLocal();
    await saveStore(db, store(1, "ICA Kvantum Kungsholmen", "Stockholm", 59.33316, 18.04494, "Fleminggatan 16"));
    await saveStore(db, store(2, "ICA Nära Södermalm", "Stockholm", 59.3151, 18.0711));
    await saveStore(db, store(3, "ICA Supermarket Olskroken", "Göteborg", 57.7153, 12.0005));
    await saveStore(db, store(4, "ICA Nära Okänd", "Ingenstans", null, null));
  });

  it("lists the nearest stores first, with the distance, leaving out those with no known place", async () => {
    const near = await findStores(db, { near: { lat: 59.334, lng: 18.045 } });
    expect(near.map((s) => s.id)).toEqual(["ica-1", "ica-2", "ica-3"]);
    expect(near[0]).toEqual({
      id: "ica-1",
      chain: "ICA",
      name: "ICA Kvantum Kungsholmen",
      address: "Fleminggatan 16",
      city: "Stockholm",
      distanceKm: 0.1,
    });
    expect(near[2].distanceKm).toBeGreaterThan(390);
    expect(await findStores(db, { near: { lat: 59.334, lng: 18.045 } }, 1)).toHaveLength(1);
  });

  it("searches name, street and town, whatever the case or the dots over the letters", async () => {
    const ids = async (query: string) => (await findStores(db, { query })).map((s) => s.id);
    expect(await ids("sodermalm")).toEqual(["ica-2"]);
    expect(await ids("GÖTEBORG")).toEqual(["ica-3"]);
    expect(await ids("fleminggatan")).toEqual(["ica-1"]);
    expect(await ids("nära stockholm")).toEqual(["ica-2"]);
    expect(await ids("  ")).toEqual([]);
    expect(await ids("lidl")).toEqual([]);
  });

  it("brings a store up to date when it is saved again", async () => {
    await saveStore(db, store(3, "ICA Supermarket Olskroken", "Göteborg", 57.7153, 12.0005, "Redbergsvägen 14"));
    expect((await findStores(db, { query: "olskroken" }))[0].address).toBe("Redbergsvägen 14");
  });
});

describe("stockholmDate", () => {
  it("uses Swedish time, not UTC", () => {
    expect(stockholmDate(new Date("2026-11-16T23:30:00Z"))).toBe("2026-11-17");
  });
});

describe("a store's own search", () => {
  it("is asked for the cheapest per kilo or litre first", () => {
    expect(searchUrl("Willys", "kvarg naturell")).toBe(
      "https://www.willys.se/search?q=kvarg%20naturell&size=100&page=0&sort=compareprice%3Aasc",
    );
    expect(searchUrl("Hemköp", "kaffe")).toContain("https://www.hemkop.se/search?q=kaffe&");
    expect(() => searchUrl("ICA", "kvarg")).toThrow();
  });

  it("gives the products with what they cost per unit", () => {
    const products = parseProducts(fixture("willys-search.json"));
    expect(products).toHaveLength(8);
    expect(products[1]).toEqual({
      title: "Naturell Kvarg 0,3%",
      brand: "Eldorado",
      volume: "500g",
      price: "13,90 kr",
      comparePrice: { value: 27.8, unit: "kg" },
      image: "https://assets.axfood.se/image/upload/f_auto,t_200/07340083435539_C1L1_s03",
    });
    expect(products.map((p) => p.comparePrice.value)).toEqual([23.9, 27.8, 27.9, 27.9, 32.11, 47.25, 57.8, 54]);
  });

  it("gives the ordinary price of a product that is on offer", () => {
    const eldorado = parseProducts(fixture("hemkop-search.json")).find((p) => p.brand === "Eldorado")!;
    // 27 kr a kilo on offer this week; 29,32 is what it costs otherwise.
    expect(eldorado).toMatchObject({ price: "14,66 kr", comparePrice: { value: 29.32, unit: "kg" } });
  });

  it("skips what has no price per unit, and refuses what is not a search answer", () => {
    const json = { results: [{ name: "Tidning", price: "49 kr" }, { name: "Kvarg", price: "10 kr", comparePrice: "20,00 kr", comparePriceUnit: "kg" }] };
    expect(parseProducts(json)).toEqual([
      { title: "Kvarg", brand: null, volume: null, price: "10 kr", comparePrice: { value: 20, unit: "kg" }, image: null },
    ]);
    expect(() => parseProducts({ error: "nope" })).toThrow();
  });
});
