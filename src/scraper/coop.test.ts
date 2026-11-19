import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { productKeyFor } from "@/server/deals";
import { coopStoreUrl, formatCoopComparePrice, isCoopOffers, isCoopStoreList, parseCoopOffers, parseCoopStores } from "./coop";

// Cut-down copies of what Coop's pages got on 2026-11-18.
const fixture = (name: string): unknown => JSON.parse(readFileSync(`src/scraper/fixtures/${name}`, "utf8"));
const offers = () => parseCoopOffers(fixture("coop-offers.json"));
const named = (title: string) => offers().find((o) => o.title === title)!;

describe("formatCoopComparePrice", () => {
  it.each([
    ["72,50/kg.", "72,50 kr/kg"],
    ["125kr/kg.", "125 kr/kg"],
    ["11,67-23,33/kg.", "11,67–23,33 kr/kg"],
    ["140,63-250kr/kg.", "140,63–250 kr/kg"],
    ["65kr/liter.", "65 kr/liter"],
  ])("%j → %j", (value, expected) => {
    expect(formatCoopComparePrice(value)).toBe(expected);
  });
});

describe("parseCoopOffers", () => {
  it("reads a store's offers, each once though they come in several groups", () => {
    expect(offers()).toHaveLength(10);
    expect(named("Snacktomater")).toEqual({
      chain: "Coop",
      key: expect.stringMatching(/^\d+-\d+-\d+$/),
      title: "Snacktomater",
      brand: "Spanien/Marocko/Coop",
      volume: "400 g",
      offer: "29 kr/st",
      validFrom: "2026-11-16",
      validTo: "2026-11-22",
      memberOnly: true,
      image: "https://res.cloudinary.com/coopsverige/image/upload/v1727181886/cloud/388638.png",
      description: "Klass 1",
      comparePrice: "72,50 kr/kg",
      regularPrice: null,
      save: null,
      limit: null,
    });
  });

  it("puts every kind of price in words", () => {
    expect(named("Kexchoklad")).toMatchObject({ offer: "2 för 15 kr", memberOnly: false, comparePrice: "125 kr/kg" });
    expect(named("Färsk fläskfilé")).toMatchObject({ offer: "79,90 kr/kg", limit: "Max 3 st/hushåll" });
    expect(named("Hushållsost").offer).toBe("75 kr/kg");
    expect(named("Grötklämmis").offer).toBe("5 för 55 kr · 10 för 100 kr");
    expect(named("Babyvård").offer).toBe("20 % rabatt vid köp av 2");
    expect(named("Kryddor i påse").offer).toBe("Köp 5, betala för 4");
  });

  it("falls back on Coop's own price tag for a kind of offer it has not seen", () => {
    const doc = (priceInformation: unknown, unifiedSplash: unknown) => ({
      sortingGroups: [
        {
          offers: [
            { id: "1", campaignStartDate: "2026-11-16T00:00:00", campaignEndDate: "2026-11-22T23:59:59", priceInformation, unifiedSplash, content: { title: "Kaffe" } },
          ],
        },
      ],
    });
    expect(parseCoopOffers(doc({ termStyle: "Something New" }, { prefix: "Från", value: "39:-" }))[0].offer).toBe("Från 39 kr");
    // Nothing to say about the price: no offer.
    expect(parseCoopOffers(doc({ termStyle: "Something New" }, {}))).toEqual([]);
  });

  it("only takes pictures from Coop's own corner of the image server", () => {
    const doc = (imageUrl: string) => ({
      sortingGroups: [
        {
          offers: [
            {
              id: "1",
              campaignStartDate: "2026-11-16T00:00:00",
              campaignEndDate: "2026-11-22T23:59:59",
              priceInformation: { termStyle: "Discount Price", discountValue: 10, quantity: 1, unit: "st" },
              content: { title: "Kaffe", imageUrl },
            },
          ],
        },
      ],
    });
    expect(parseCoopOffers(doc("//evil.example/coopsverige/x.png"))[0].image).toBeNull();
    expect(parseCoopOffers(doc("//res.cloudinary.com/someone-else/x.png"))[0].image).toBeNull();
    expect(parseCoopOffers(doc("//res.cloudinary.com/coopsverige/x.png"))[0].image).toBe("https://res.cloudinary.com/coopsverige/x.png");
  });

  it("takes an empty answer as a store without offers this week", () => {
    expect(parseCoopOffers({})).toEqual([]);
  });

  it("fails loudly when the answer has another shape", () => {
    expect(() => parseCoopOffers({ error: "Internal error" })).toThrow(/no sortingGroups/);
    expect(() => parseCoopOffers({ sortingGroups: "none" })).toThrow(/no sortingGroups/);
    expect(() => parseCoopOffers([])).toThrow(/no sortingGroups/);
    expect(() => parseCoopOffers(null)).toThrow(/no sortingGroups/);
  });

  it("matches everyday titles to the register", () => {
    expect(productKeyFor(named("Hushållsost"))).not.toBeNull();
    expect(productKeyFor(named("Vaniljyoghurt"))).not.toBeNull();
  });
});

describe("parseCoopStores", () => {
  it("reads the stores with where they are and their own page", () => {
    const stores = parseCoopStores(fixture("coop-stores.json"));
    expect(stores).toHaveLength(3);
    expect(stores.find((s) => s.name === "Coop Finn Malmgren")).toEqual({
      id: "coop-016034",
      chain: "Coop",
      name: "Coop Finn Malmgren",
      address: "Finn Malmgrens Väg 11",
      zip: "12138",
      city: "Johanneshov",
      lat: 59.2954177,
      lng: 18.1011712,
      path: "/butiker-erbjudanden/coop/coop-finn-malmgren/",
    });
    expect(coopStoreUrl(stores[0].path)).toMatch(/^https:\/\/www\.coop\.se\/butiker-erbjudanden\//);
  });

  it("skips entries that could not be a store's page, and misplaced stores lose their place", () => {
    const ok = { ledgerAccountNumber: "1", name: "Coop X", url: "/butiker-erbjudanden/coop/coop-x/", latitude: 0, longitude: 18 };
    expect(parseCoopStores([ok, { ...ok, url: "https://evil.example/" }, { ...ok, ledgerAccountNumber: "abc" }, { ...ok, name: "" }])).toEqual([
      expect.objectContaining({ id: "coop-1", lat: null, lng: null }),
    ]);
    expect(() => parseCoopStores({})).toThrow(/store list/);
  });
});

describe("recognising what Coop's pages ask for", () => {
  it("tells the store list and a store's offers from everything else", () => {
    expect(isCoopStoreList("https://proxy.api.coop.se/external/store/stores/map?conceptIds=12,6,95&api-version=v2")).toBe(true);
    expect(isCoopStoreList("https://proxy.api.coop.se/external/store/stores/016021?api-version=v7")).toBe(false);
    expect(isCoopOffers("https://external.api.coop.se/dke/offers/sorting-groups/196183?api-version=v3&clustered=true&grouped=true")).toBe(true);
    expect(isCoopOffers("https://external.api.coop.se/dke/offers/tv?api-version=v2")).toBe(false);
  });
});
