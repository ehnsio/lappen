import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { createLocal, type Db } from "@/db";
import { deals } from "@/db/schema";
import { currentDeals, importDeals, productKeyFor } from "@/server/deals";
import { formatIcaComparePrice, icaOffersUrl, parseIcaOffers } from "./ica";

// A cut-down copy of what one store's offers page carried on 2026-11-18.
const fixture = (): unknown => JSON.parse(readFileSync("src/scraper/fixtures/ica-offers.json", "utf8"));
const TODAY = "2026-11-18";
const ica = () => parseIcaOffers(fixture(), TODAY);
const named = (title: string) => ica().find((o) => o.title === title)!;

describe("formatIcaComparePrice", () => {
  it.each([
    ["20:00/kg", "20 kr/kg"],
    ["163:40-166:67/kg", "163,40–166,67 kr/kg"],
    ["16:67/liter + pant", "16,67 kr/liter + pant"],
    ["45:45/liter, 75:00-85:71/kg", "45,45 kr/liter, 75–85,71 kr/kg"],
    ["11 000:00/kg", "11 000 kr/kg"],
    ["0:88/st", "0,88 kr/st"],
  ])("%j → %j", (value, expected) => {
    expect(formatIcaComparePrice(value)).toBe(expected);
  });
});

describe("parseIcaOffers", () => {
  it("reads a store's offers", () => {
    expect(ica()).toHaveLength(10);
    expect(named("Småcitrus i nät")).toEqual({
      chain: "ICA",
      key: "5004211273",
      title: "Småcitrus i nät",
      brand: "ICA. Spanien",
      volume: "1 kg",
      offer: "20 kr/st",
      validFrom: TODAY,
      validTo: "2026-11-22",
      memberOnly: true,
      image: "https://assets.icanet.se/c_lpad,q_auto,f_auto,w_200,h_200/nn6k1tqo2j1bxknjlce6",
      description: "Klass 1",
      comparePrice: "20 kr/kg",
      regularPrice: "28,90 kr",
      save: null,
      limit: null,
    });
  });

  it("keeps multi-buy offers, deposits, price ranges and limits as the store writes them", () => {
    expect(named("Läsk")).toMatchObject({
      offer: "2 för 110 kr +pant",
      comparePrice: "16,67 kr/liter + pant",
      regularPrice: "77,78–80,80 kr",
      limit: "Max 1 köp/hushåll",
    });
  });

  it("counts coupons for members as member offers, and the rest as for everyone", () => {
    expect(named("Smör").memberOnly).toBe(true);
    expect(named("Handdiskmedel").memberOnly).toBe(false);
  });

  it("leaves out a brand or a size that says nothing", () => {
    expect(named("Kålrot")).toMatchObject({ brand: null, volume: null, offer: "25 kr/kg" });
  });

  it("skips offers that are already over", () => {
    expect(parseIcaOffers(fixture(), "2026-11-25").length).toBeLessThan(10);
    expect(parseIcaOffers(fixture(), "2027-01-01")).toEqual([]);
  });

  it("only takes pictures from ICA's own image server", () => {
    const doc = (picture: unknown) => ({
      offers: { weeklyOffers: [{ id: "1", details: { name: "Smör", mechanicInfo: "39 kr/st" }, validTo: "2026-11-22T00:00:00", picture }] },
    });
    expect(parseIcaOffers(doc({ baseUrl: "https://evil.example", fileName: "abc" }), TODAY)[0].image).toBeNull();
    expect(parseIcaOffers(doc({ baseUrl: "https://assets.icanet.se", fileName: "../x" }), TODAY)[0].image).toBeNull();
    expect(parseIcaOffers(doc({ baseUrl: "https://assets.icanet.se", fileName: "abc" }), TODAY)[0].image).toBe(
      "https://assets.icanet.se/c_lpad,q_auto,f_auto,w_200,h_200/abc",
    );
  });

  it("fails loudly when the page has another shape", () => {
    expect(() => parseIcaOffers({ offers: {} }, TODAY)).toThrow(/no weeklyOffers/);
    expect(() => parseIcaOffers(null, TODAY)).toThrow(/no weeklyOffers/);
  });

  it("builds the address of the reference store's offers page", () => {
    expect(icaOffersUrl()).toBe("https://www.ica.se/erbjudanden/ica-kvantum-kungsholmen-1004599/");
  });

  it("matches everyday titles to the register", () => {
    expect(productKeyFor(named("Smör"))).not.toBeNull();
    expect(productKeyFor(named("Hallon i ask"))).not.toBeNull();
  });
});

describe("importing ICA offers", () => {
  let db: Db;
  beforeAll(async () => {
    db = await createLocal();
  });

  it("keeps an offer that runs into the next week as one row, though its start date is not known", async () => {
    await importDeals(db, "ICA", ica());
    const nextWeek = parseIcaOffers(fixture(), "2026-11-20");
    await importDeals(db, "ICA", nextWeek);
    expect(await db.$count(deals)).toBe(10);
    const shown = await currentDeals(db, "2026-11-20");
    expect(shown).toHaveLength(nextWeek.length);
    // The day it was first seen stays.
    expect(shown.every((d) => d.validFrom === TODAY)).toBe(true);
  });
});
