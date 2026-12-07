import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createLocal, type Db } from "@/db";
import { deals, unmatched } from "@/db/schema";
import {
  clearDeals,
  currentDeals,
  findStores,
  importDeals,
  nextWeekFoundAt,
  pathsFetchedSince,
  productKeyFor,
  saveStore,
  stockholmDate,
  storesForNextWeek,
  tallyUnmatched,
} from "@/server/deals";
import { formatOffer, hemkopOffersUrl, offersUrl, parseHemkopStores, parseOffers } from "./axfood";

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

  it("builds the request for a chain's reference store, and for one Hemköp store", () => {
    expect(offersUrl("Willys")).toBe("https://www.willys.se/search/campaigns/offline?q=2110&type=PERSONAL_GENERAL&page=0&size=500");
    expect(offersUrl("Willys Hemma")).toContain("https://www.willys.se/search/campaigns/offline?q=2853&");
    expect(hemkopOffersUrl("4129")).toBe("https://www.hemkop.se/search/campaigns/offline?q=4129&type=PERSONAL_GENERAL&page=0&size=500");
    // No store stands in for Hemköp or ICA: their stores have offers of their own.
    expect(() => offersUrl("Hemköp")).toThrow();
    expect(() => offersUrl("ICA")).toThrow();
  });
});

describe("Hemköp's store list", () => {
  const store = (storeId: unknown, name: unknown, more: object = {}) => ({
    storeId,
    name,
    address: { line1: "Karlbergsvägen 24", postalCode: "113 27", town: "Stockholm" },
    geoPoint: { latitude: 59.3431, longitude: 18.046 },
    ...more,
  });

  it("reads each store with where it is", () => {
    expect(parseHemkopStores([store("4129", "Hemköp Stockholm Odenplan")])).toEqual([
      {
        id: "hemkop-4129",
        chain: "Hemköp",
        name: "Hemköp Stockholm Odenplan",
        address: "Karlbergsvägen 24",
        zip: "113 27",
        city: "Stockholm",
        lat: 59.3431,
        lng: 18.046,
        path: "4129",
      },
    ]);
  });

  it("skips entries without a number or a name, and lists a store once", () => {
    const stores = parseHemkopStores([store("4129", "A"), store("4129", "A"), store("4127", ""), store("../x", "B"), store(null, "C"), null]);
    expect(stores.map((s) => s.id)).toEqual(["hemkop-4129"]);
  });

  it("leaves a position outside Sweden, or a missing one, unknown", () => {
    const [far, none] = parseHemkopStores([
      store("1", "A", { geoPoint: { latitude: 0, longitude: 18 } }),
      store("2", "B", { geoPoint: null, address: null }),
    ]);
    expect(far).toMatchObject({ lat: null, lng: null });
    expect(none).toMatchObject({ lat: null, lng: null, address: null, city: null });
  });

  it("fails loudly when the list has another shape", () => {
    expect(() => parseHemkopStores({ error: "nope" })).toThrow(/unexpected store list/);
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
  /** A Tuesday in week 47, when the fixtures' offers run. */
  const at = { today: "2026-11-17" };

  it("stores a store's offers and serves the ones valid today", async () => {
    const summary = await importDeals(db, "willys", willys(), at);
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
    await importDeals(db, "hemkop", hemkop(), at);
    expect(await shown("hemkop")).toHaveLength(10);
    expect(await currentDeals(db, ["willys", "hemkop"], "2026-11-17")).toHaveLength(20);
    expect(await currentDeals(db, [], "2026-11-17")).toEqual([]);
    expect(await shown("ica-1")).toEqual([]);
  });

  it("replaces what the store had, keeps no history, and leaves other stores alone", async () => {
    await importDeals(db, "willys", willys().slice(0, 3), at);
    expect(await shown("willys")).toHaveLength(3);
    expect(await shown("hemkop")).toHaveLength(10);
    expect((await db.select().from(deals)).filter((d) => d.storeId === "willys")).toHaveLength(3);
  });

  it("stores an offer once when the source lists it twice", async () => {
    await importDeals(db, "willys", [...willys(), ...willys()], at);
    expect(await shown("willys")).toHaveLength(10);
  });

  it("keeps a chain's stored deals when a fetch comes back empty", async () => {
    await expect(importDeals(db, "willys", [], at)).rejects.toThrow(/no offers/);
    expect(await shown("willys")).toHaveLength(10);
  });

  it("lets a single store have no offers, keeping what it had until it ends", async () => {
    await importDeals(db, "ica-1", willys().slice(0, 2), at);
    await importDeals(db, "ica-1", [], { allowEmpty: true, ...at });
    expect(await shown("ica-1")).toHaveLength(2);
    // Days later, what has ended is gone with the next import.
    await importDeals(db, "ica-1", [], { allowEmpty: true, today: "2026-12-01" });
    expect(await db.select().from(deals).where(eq(deals.storeId, "ica-1"))).toEqual([]);
  });

  it("clears a store that is no longer read", async () => {
    await importDeals(db, "ica-2", willys().slice(0, 2), at);
    await clearDeals(db, "ica-2");
    expect(await shown("ica-2")).toEqual([]);
  });

  describe("next week's offers, published early", () => {
    // Week 47 is 16–22 Nov 2026, week 48 is 23–29 Nov.
    const nextWeeks = () =>
      willys()
        .slice(0, 4)
        .map((o) => ({ ...o, title: `${o.title} v48`, validFrom: "2026-11-23", validTo: "2026-11-29" }));
    const titles = async (store: string, day: string) => (await shown(store, day)).map((d) => d.title);

    it("adds next week's on Sunday and keeps the offers still running", async () => {
      await importDeals(db, "lidl", willys(), at);
      const summary = await importDeals(db, "lidl", nextWeeks(), { today: "2026-11-22" });
      expect(summary.nextWeek).toBe(4);
      const sunday = await titles("lidl", "2026-11-22");
      expect(sunday.filter((t) => t.endsWith("v48"))).toHaveLength(4);
      expect(sunday.length).toBeGreaterThan(4);
    });

    it("replaces next week's with the next fetch of next week's, and with Monday's fetch", async () => {
      await importDeals(db, "lidl", nextWeeks().slice(0, 2), { today: "2026-11-22" });
      expect((await titles("lidl", "2026-11-22")).filter((t) => t.endsWith("v48"))).toHaveLength(2);
      // On Monday the offers fetched on Sunday are running ones, and Monday's fetch replaces them.
      const monday = [{ ...nextWeeks()[3], title: "Måndagens", validFrom: "2026-11-23" }];
      await importDeals(db, "lidl", monday, { today: "2026-11-23" });
      expect(await titles("lidl", "2026-11-23")).toEqual(["Måndagens"]);
    });

    it("serves running offers and next week's, but not those starting later this week", async () => {
      const later = { ...willys()[0], title: "Från torsdag", validFrom: "2026-11-19", validTo: "2026-11-22" };
      await importDeals(db, "willys-hemma", [...willys().slice(0, 2), later, ...nextWeeks().slice(0, 1)], at);
      const tuesday = await titles("willys-hemma", "2026-11-17");
      expect(tuesday).toHaveLength(3);
      expect(tuesday).not.toContain("Från torsdag");
      expect(await titles("willys-hemma", "2026-11-19")).toContain("Från torsdag");
    });
  });

  it("knows when a chain's next week was first stored, and which stores were read since", async () => {
    const fresh = await createLocal();
    const thursday = "2026-11-19";
    const store = (n: number) => ({ id: `hemkop-${n}`, chain: "Hemköp", name: `Hemköp ${n}`, address: null, zip: null, city: null, lat: null, lng: null, path: `${n}` });
    await importDeals(fresh, "hemkop-1", hemkop(), { today: thursday });
    await saveStore(fresh, store(1));
    expect(await nextWeekFoundAt(fresh, "Hemköp", thursday)).toBeNull();

    const v48 = hemkop()
      .slice(0, 2)
      .map((o) => ({ ...o, validFrom: "2026-11-23", validTo: "2026-11-29" }));
    await importDeals(fresh, "hemkop-2", v48, { today: thursday });
    const found = await nextWeekFoundAt(fresh, "Hemköp", thursday);
    expect(found).toBeInstanceOf(Date);
    expect(await nextWeekFoundAt(fresh, "Willys", thursday)).toBeNull();
    // Seen from the week after, those offers are this week's: no next week is found.
    expect(await nextWeekFoundAt(fresh, "Hemköp", "2026-11-24")).toBeNull();

    await saveStore(fresh, store(2));
    expect([...(await pathsFetchedSince(fresh, "Hemköp", found!))]).toEqual(["2"]);
  });

  it("looks at a few stores for next week, reads them all once it is out, and the rest the day after", async () => {
    const fresh = await createLocal();
    const thursday = "2026-11-19";
    const store = (n: number) => ({ id: `coop-${n}`, chain: "Coop", name: `Coop ${n}`, address: null, zip: null, city: null, lat: null, lng: null, path: `${n}` });
    const all = [1, 2, 3, 4, 5, 6].map(store);
    // Store 5 was read this week, so it is looked at first.
    await importDeals(fresh, "coop-5", hemkop(), { today: thursday });
    await saveStore(fresh, store(5));

    const out = new Set<string>();
    const looked: string[] = [];
    const read = async (s: ReturnType<typeof store>) => {
      looked.push(s.path);
      const v48 = out.has(s.path)
        ? hemkop()
            .slice(0, 2)
            .map((o) => ({ ...o, chain: "Coop" as const, validFrom: "2026-11-23", validTo: "2026-11-29" }))
        : hemkop().map((o) => ({ ...o, chain: "Coop" as const }));
      const summary = await importDeals(fresh, s.id, v48, { today: thursday });
      await saveStore(fresh, s);
      return summary.nextWeek;
    };
    const quiet = { log: () => {}, today: thursday };

    expect(await storesForNextWeek(fresh, "Coop", all, read, quiet)).toBeNull();
    expect(looked).toEqual(["5", "1", "2"]);

    // A day later the chain has published: the first store looked at has next week.
    out.add("1").add("2");
    looked.length = 0;
    const first = await storesForNextWeek(fresh, "Coop", all, read, quiet);
    expect(looked).toEqual(["1"]);
    expect(first?.map((s) => s.path)).toEqual(["2", "3", "4", "5", "6"]);

    // The run broke off after store 2; the next morning reads what is left, and looks at nothing first.
    await read(store(2));
    looked.length = 0;
    const next = await storesForNextWeek(fresh, "Coop", all, read, quiet);
    expect(looked).toEqual([]);
    expect(next?.map((s) => s.path)).toEqual(["3", "4", "5", "6"]);
  });

  it("tallies offer titles the register does not know, once each", async () => {
    await tallyUnmatched(db, ["Tomtebloss 10-pack", "tomtebloss 10-pack", "Glöggmugg"]);
    const rows = (await db.select().from(unmatched)).filter((r) => r.source === "offer");
    expect(rows.find((r) => r.sampleText === "Tomtebloss 10-pack")?.count).toBe(1);
    expect(rows.map((r) => r.sampleText)).toContain("Glöggmugg");
  });

  it("stores nothing in a dry run", async () => {
    const fresh = await createLocal();
    const summary = await importDeals(fresh, "willys", willys(), { write: false, ...at });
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
