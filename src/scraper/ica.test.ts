import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { createLocal, type Db } from "@/db";
import { deals } from "@/db/schema";
import { currentDeals, importDeals, productKeyFor } from "@/server/deals";
import { formatIcaComparePrice, icaOffersUrl, icaStorePaths, isIcaStoreUnpublished, parseIcaOffers, parseIcaStore } from "./ica";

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
    expect(parseIcaOffers(doc({ baseUrl: "https://assets.icanet.se.evil.example", fileName: "abc" }), TODAY)[0].image).toBeNull();
    expect(parseIcaOffers(doc({ baseUrl: "https://assets.icanet.se", fileName: "../x" }), TODAY)[0].image).toBeNull();
    expect(parseIcaOffers(doc({ fileName: "abc" }), TODAY)[0].image).toBeNull();
    expect(parseIcaOffers(doc({ baseUrl: "https://assets.icanet.se", fileName: "abc" }), TODAY)[0].image).toBe(
      "https://assets.icanet.se/c_lpad,q_auto,f_auto,w_200,h_200/abc",
    );
  });

  it("has a picture for every offer, however the store's page addresses it", () => {
    // The page gives the server's name alone for a few offers; for the rest a slash follows, or
    // instructions for laying several products' pictures over each other.
    const plain = "https://assets.icanet.se/c_lpad,q_auto,f_auto,w_200,h_200/";
    expect(ica().filter((o) => !o.image)).toEqual([]);
    expect(named("Smör").image).toBe(`${plain}t07goo7z62vxt6jl4z7h`);
    expect(named("Läsk").image).toBe(`${plain}rlr2cmf5yk3vbbfkcfra`);
    expect(named("Familjefavoriter").image).toBe(`${plain}kc2fmupcsgkq4hiiuunv`);
  });

  it("fails loudly when the page has another shape", () => {
    expect(() => parseIcaOffers({ offers: {} }, TODAY)).toThrow(/no weeklyOffers/);
    expect(() => parseIcaOffers(null, TODAY)).toThrow(/no weeklyOffers/);
  });

  it("builds the address of a store's offers page", () => {
    expect(icaOffersUrl("ica-kvantum-kungsholmen-1004599")).toBe("https://www.ica.se/erbjudanden/ica-kvantum-kungsholmen-1004599/");
  });

  it("matches everyday titles to the register", () => {
    expect(productKeyFor(named("Smör"))).not.toBeNull();
    expect(productKeyFor(named("Hallon i ask"))).not.toBeNull();
  });
});

describe("parseIcaStore", () => {
  const PATH = "ica-kvantum-kungsholmen-1004599";

  it("reads which store the page is for and where it is", () => {
    expect(parseIcaStore(fixture(), PATH)).toEqual({
      id: "ica-1004599",
      chain: "ICA",
      name: "ICA Kvantum Kungsholmen",
      address: "Fleminggatan 16",
      zip: "11226",
      city: "Stockholm",
      lat: 59.33316,
      lng: 18.04494,
      path: PATH,
    });
  });

  it("does not take a page for another store than the one asked for", () => {
    expect(parseIcaStore(fixture(), "ica-nara-annan-1009999")).toBeNull();
    expect(parseIcaStore({}, PATH)).toBeNull();
  });

  it("would rather not know where a store is than place it outside Sweden", () => {
    const moved = { headerStore: { activeStore: { accountNumber: "1004599", name: "ICA", latitude: "0", longitude: "18.04" } } };
    expect(parseIcaStore(moved, PATH)).toMatchObject({ lat: null, lng: null });
  });
});

describe("isIcaStoreUnpublished", () => {
  // What the page of a store that has not opened yet carried on 2026-11-18.
  const PATH = "maxi-ica-stormarknad-mariestad-1184015";
  const unpublished = {
    headerStore: { activeStore: {}, isStoreSelected: false },
    epi: { jsonData: { storeInfoModel: { accountNumber: "1184015", storeName: "Maxi ICA Stormarknad Mariestad" } } },
    offers: { weeklyOffers: [] },
  };

  it("knows a store ICA lists but publishes nothing for", () => {
    expect(isIcaStoreUnpublished(unpublished, PATH)).toBe(true);
    expect(parseIcaStore(unpublished, PATH)).toBeNull();
  });

  it("does not take an ordinary store, or a page that went wrong, for one", () => {
    expect(isIcaStoreUnpublished(fixture(), "ica-kvantum-kungsholmen-1004599")).toBe(false);
    // Another store's page, a page with offers but no store, and no data at all are all faults.
    expect(isIcaStoreUnpublished(unpublished, "ica-nara-annan-1009999")).toBe(false);
    expect(isIcaStoreUnpublished({ ...unpublished, offers: { weeklyOffers: [{}] } }, PATH)).toBe(false);
    expect(isIcaStoreUnpublished({ ...unpublished, offers: {} }, PATH)).toBe(false);
    expect(isIcaStoreUnpublished(null, PATH)).toBe(false);
  });
});

describe("icaStorePaths", () => {
  it("takes the offers pages from ICA's list of pages, each once", () => {
    const loc = (url: string) => `<url><loc>${url}</loc></url>`;
    const sitemap = [
      loc("https://www.ica.se/erbjudanden/ica-supermarket-tannefors-1003503/"),
      loc("https://www.ica.se/butiker/kvantum/stockholm/ica-kvantum-kungsholmen-1004599/om-oss/"),
      loc("https://www.ica.se/erbjudanden/ica-kvantum-kungsholmen-1004599/"),
      loc("https://www.ica.se/erbjudanden/ica-kvantum-kungsholmen-1004599/"),
      loc("https://evil.example/erbjudanden/x-1/"),
    ].join("");
    expect(icaStorePaths(sitemap)).toEqual(["ica-kvantum-kungsholmen-1004599", "ica-supermarket-tannefors-1003503"]);
  });
});

describe("importing ICA offers", () => {
  let db: Db;
  beforeAll(async () => {
    db = await createLocal();
  });

  it("replaces a store's offers each week, though their start date is not known", async () => {
    await importDeals(db, "ica-1004599", ica());
    const nextWeek = parseIcaOffers(fixture(), "2026-11-20");
    await importDeals(db, "ica-1004599", nextWeek);
    expect(await db.$count(deals)).toBe(nextWeek.length);
    expect(await currentDeals(db, ["ica-1004599"], "2026-11-20")).toHaveLength(nextWeek.length);
  });
});
