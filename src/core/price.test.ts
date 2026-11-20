import { describe, expect, it } from "vitest";
import {
  cleanKnownPrice,
  cleanQuery,
  comparePriceOf,
  formatUnitPrice,
  isDearer,
  packSize,
  parsePrice,
  storeSearchUrl,
  versusKnown,
} from "./price";

describe("comparePriceOf", () => {
  it("reads what a kilo or a litre costs, from the lower end of a range", () => {
    expect(comparePriceOf({ comparePrice: "72,50 kr/kg" })).toEqual({ value: 72.5, unit: "kg" });
    expect(comparePriceOf({ comparePrice: "163,40–166,67 kr/kg" })).toEqual({ value: 163.4, unit: "kg" });
    expect(comparePriceOf({ comparePrice: "11 000 kr/kg" })).toEqual({ value: 11000, unit: "kg" });
    expect(comparePriceOf({ comparePrice: "16,67 kr/liter + pant" })).toEqual({ value: 16.67, unit: "l" });
    expect(comparePriceOf({ comparePrice: "35,18 kr/l" })).toEqual({ value: 35.18, unit: "l" });
    expect(comparePriceOf({ comparePrice: "3,13 kr/st" })).toEqual({ value: 3.13, unit: "st" });
    expect(comparePriceOf({ comparePrice: null })).toBeNull();
    expect(comparePriceOf({ comparePrice: "billigt" })).toBeNull();
  });

  it("works it out when the store says none, where nothing has to be guessed", () => {
    // The offer is itself per kilo or litre.
    expect(comparePriceOf({ offer: "89,90 kr/kg", volume: "Ca 1,6 kg" })).toEqual({ value: 89.9, unit: "kg" });
    expect(comparePriceOf({ offer: "14,90 kr/l" })).toEqual({ value: 14.9, unit: "l" });
    // A price per piece, for a pack of one exact size.
    expect(comparePriceOf({ offer: "19 kr/st", volume: "1000 g" })).toEqual({ value: 19, unit: "kg" });
    expect(comparePriceOf({ offer: "12,95 kr/st", volume: "250g" })).toEqual({ value: 51.8, unit: "kg" });
    expect(comparePriceOf({ offer: "19,90 kr/st +pant", volume: "33 cl" })).toEqual({ value: 60.3, unit: "l" });
    expect(comparePriceOf({ offer: "3 för 25 kr", volume: "250 g" })).toEqual({ value: 33.33, unit: "kg" });
    // What the store says wins over what could be worked out.
    expect(comparePriceOf({ comparePrice: "20 kr/kg", offer: "19 kr/st", volume: "1000 g" })).toEqual({ value: 20, unit: "kg" });
  });

  it("says nothing rather than guess", () => {
    expect(comparePriceOf({ offer: "2 för 55 kr", volume: "170-250 g" })).toBeNull();
    expect(comparePriceOf({ offer: "69,95 kr/st", volume: "Ca 590 g" })).toBeNull();
    expect(comparePriceOf({ offer: "125 kr/st", volume: "40p" })).toBeNull();
    expect(comparePriceOf({ offer: "3 för 69 kr", volume: "420g, 550g, 500g" })).toBeNull();
    expect(comparePriceOf({ offer: "20 % rabatt", volume: "500 g" })).toBeNull();
    expect(comparePriceOf({ offer: "99 kr/st", volume: null })).toBeNull();
    expect(comparePriceOf({})).toBeNull();
  });
});

describe("packSize", () => {
  it.each([
    ["500g", { amount: 0.5, unit: "kg" }],
    ["1,5 l", { amount: 1.5, unit: "l" }],
    ["2.34 kg", { amount: 2.34, unit: "kg" }],
    ["5dl", { amount: 0.5, unit: "l" }],
    ["330 ml", { amount: 0.33, unit: "l" }],
    ["400 g.", { amount: 0.4, unit: "kg" }],
    ["1 liter", { amount: 1, unit: "l" }],
  ])("%j", (volume, expected) => {
    expect(packSize(volume)).toEqual(expected);
  });

  it.each(["450-500g", "Ca 850g", "40p", "6x33 cl", "", null])("%j is not one exact size", (volume) => {
    expect(packSize(volume)).toBeNull();
  });
});

describe("a typed price", () => {
  it.each([
    ["27,90", 27.9],
    ["27.9", 27.9],
    ["28", 28],
    [" 28 kr ", 28],
    ["139,5kr", 139.5],
  ])("%j", (typed, value) => {
    expect(parsePrice(typed)).toBe(value);
  });

  it.each(["", "0", "billigt", "27,905", "-5", "12 345 678", "2 för 30"])("%j is not a price", (typed) => {
    expect(parsePrice(typed)).toBeNull();
  });

  it("is shown the Swedish way", () => {
    expect(formatUnitPrice({ value: 27.8, unit: "kg" })).toBe("27,80 kr/kg");
    expect(formatUnitPrice({ value: 19, unit: "l" })).toBe("19 kr/l");
  });
});

describe("a known price", () => {
  it("is stored only when it is one, trimmed to what is needed", () => {
    expect(cleanKnownPrice({ value: 27.804, unit: "kg", at: "2026-11-20T10:00:00Z", where: " Willys ", what: "x".repeat(300), extra: 1 })).toEqual({
      value: 27.8,
      unit: "kg",
      at: "2026-11-20T10:00:00Z",
      where: "Willys",
      what: "x".repeat(120),
    });
    expect(cleanKnownPrice({ value: 5, unit: "tvätt", at: "" })).toEqual({ value: 5, unit: "tvätt", at: "" });
    // The store it is in: its name, and its id when it is a store a list can follow.
    expect(cleanKnownPrice({ value: 5, unit: "kg", at: "", where: "ICA Kvantum Kungsholmen", storeId: "ica-1004599" })).toEqual({
      value: 5,
      unit: "kg",
      at: "",
      where: "ICA Kvantum Kungsholmen",
      storeId: "ica-1004599",
    });
    expect(cleanKnownPrice({ value: 5, unit: "kg", at: "", where: "Willys", storeId: "../etc" })).toEqual({ value: 5, unit: "kg", at: "", where: "Willys" });
    expect(cleanKnownPrice({ value: 5, unit: "kg", at: "", storeId: "willys" })).toEqual({ value: 5, unit: "kg", at: "" });
    for (const bad of [null, {}, { value: "28", unit: "kg" }, { value: 0, unit: "kg" }, { value: 28, unit: "kr/kg" }, { value: 1e9, unit: "kg" }, { value: NaN, unit: "kg" }]) {
      expect(cleanKnownPrice(bad)).toBeNull();
    }
  });

  it("is what an offer is measured against, when both are in the same unit", () => {
    const known = { value: 27.8, unit: "kg", at: "" };
    expect(versusKnown({ comparePrice: "48 kr/kg" }, known)).toBe(20.2);
    expect(versusKnown({ comparePrice: "23,90 kr/kg" }, known)).toBe(-3.9);
    expect(versusKnown({ offer: "12,95 kr/st", volume: "250g" }, known)).toBe(24);
    // Another measure, or none: nothing can be said.
    expect(versusKnown({ comparePrice: "33,80 kr/l" }, known)).toBeNull();
    expect(versusKnown({ offer: "2 för 30 kr" }, known)).toBeNull();
    expect(versusKnown({ comparePrice: "20 kr/kg" }, null)).toBeNull();
  });

  it("makes an offer that is no cheaper not worth showing; one that cannot be judged stays", () => {
    const known = { value: 27.8, unit: "kg", at: "" };
    expect(isDearer({ comparePrice: "48 kr/kg" }, known)).toBe(true);
    expect(isDearer({ comparePrice: "27,80 kr/kg" }, known)).toBe(true);
    expect(isDearer({ comparePrice: "27,79 kr/kg" }, known)).toBe(false);
    expect(isDearer({ comparePrice: "33,80 kr/l" }, known)).toBe(false);
    expect(isDearer({ comparePrice: "48 kr/kg" }, undefined)).toBe(false);
  });
});

describe("a store's own search on the web", () => {
  it("is where the price is read for stores that do not answer here", () => {
    expect(storeSearchUrl({ id: "ica-1004229", chain: "ICA" }, "Kvarg naturell")).toBe(
      "https://handlaprivatkund.ica.se/stores/1004229/search?q=Kvarg%20naturell",
    );
    expect(storeSearchUrl({ id: "coop-236410", chain: "Coop" }, "crème fraiche")).toBe("https://www.coop.se/handla/sok/?q=cr%C3%A8me%20fraiche");
  });

  it("is nothing for a store with no shop to search, or nothing to search for", () => {
    expect(storeSearchUrl({ id: "lidl", chain: "Lidl" }, "kvarg")).toBeNull();
    expect(storeSearchUrl({ id: "willys-hemma", chain: "Willys Hemma" }, "kvarg")).toBeNull();
    expect(storeSearchUrl({ id: "ica-1004229", chain: "ICA" }, "  ")).toBeNull();
  });
});

describe("cleanQuery", () => {
  it("makes the same search the same text", () => {
    expect(cleanQuery("  Kvarg   Naturell ")).toBe("kvarg naturell");
    expect(cleanQuery("Crème fraiche 34%")).toBe("crème fraiche 34%");
  });

  it.each(["", "k", "x".repeat(41), "kvarg<script>", "a/b", "kvarg\n?sort=1", "kvarg&size=1000#"])("refuses %j", (raw) => {
    expect(cleanQuery(raw)).toBeNull();
  });
});
