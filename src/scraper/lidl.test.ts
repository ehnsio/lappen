import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { productKeyFor } from "@/server/deals";
import { lidlOfferPages, parseLidlOffers } from "./lidl";

// Cut-down copies of Lidl's front page and of one offer page, as they were on 2026-11-18.
const fixture = (name: string) => readFileSync(`src/scraper/fixtures/${name}`, "utf8");
const WEEK = { from: "2026-11-16", to: "2026-11-22" };
const offers = () => parseLidlOffers(fixture("lidl-offers.html"), WEEK);
const named = (title: string, memberOnly = false) => offers().find((o) => o.title === title && o.memberOnly === memberOnly)!;

describe("lidlOfferPages", () => {
  it("finds this week's offer pages, with their dates", () => {
    const pages = lidlOfferPages(fixture("lidl-home.html"), "2026-11-18").filter((p) => p.to === "2026-11-22");
    expect(pages.map((p) => p.name)).toEqual([
      "Veckans frukt & grönt",
      "Måndag-söndag",
      "Torsdag-söndag",
      "Julens godsaker",
      "Upplev julmagi",
      "Lidl Plus-erbjudanden",
      "Superklipp från torsdag",
      "Veckans blommor",
    ]);
    expect(pages[1]).toEqual({
      name: "Måndag-söndag",
      url: "https://www.lidl.se/c/store/mandag-soendag/a10106774",
      from: "2026-11-16",
      to: "2026-11-22",
    });
    // Offers from Thursday are fetched on Monday too; their dates keep them back until then.
    expect(pages[2]).toMatchObject({ from: "2026-11-19", to: "2026-11-22" });
  });

  it("finds next week's pages too, published days ahead", () => {
    const next = lidlOfferPages(fixture("lidl-home.html"), "2026-11-18").filter((p) => p.from >= "2026-11-23");
    expect(next.length).toBeGreaterThan(3);
    expect(next.every((p) => p.to === "2026-11-29")).toBe(true);
  });

  it("moves on to the next week's pages when that week comes", () => {
    const next = lidlOfferPages(fixture("lidl-home.html"), "2026-11-23");
    expect(next.length).toBeGreaterThan(3);
    expect(next.every((p) => p.to === "2026-11-29")).toBe(true);
  });

  it("puts a week that crosses the new year in the right years", () => {
    const tile = (range: string) => `<div headline="Måndag-söndag" subheadline="${range}" href="/c/store/mandag-soendag/a1">`;
    expect(lidlOfferPages(tile("28/12-3/1"), "2026-12-30")[0]).toMatchObject({ from: "2026-12-28", to: "2027-01-03" });
    expect(lidlOfferPages(tile("28/12-3/1"), "2027-01-02")[0]).toMatchObject({ from: "2026-12-28", to: "2027-01-03" });
  });

  it("leaves out pages that are not weekly offers", () => {
    const html = '<div headline="Mode" subheadline="Från 16/11" href="/c/store/mode-accessoarer/a2"><a href="/c/mat-dryck/s1">';
    expect(lidlOfferPages(html, "2026-11-18")).toEqual([]);
  });
});

describe("parseLidlOffers", () => {
  it("reads the products of an offer page", () => {
    expect(named("Broccoli")).toEqual({
      chain: "Lidl",
      key: expect.stringMatching(/^\d+$/),
      title: "Broccoli",
      brand: null,
      volume: "500 g",
      offer: "14,90 kr/st",
      validFrom: expect.stringMatching(/^2026-11-1\d$/),
      validTo: "2026-11-22",
      memberOnly: false,
      image: expect.stringMatching(/^https:\/\/www\.lidl\.se\/assets\//),
      description: "Ursprung: Spanien",
      comparePrice: "29,80 kr/kg",
      regularPrice: "24,90 kr",
      save: null,
      limit: null,
    });
  });

  it("says a price per kilo as one, with how big the piece is", () => {
    expect(named("Edamer ost")).toMatchObject({
      brand: "Arla",
      offer: "69,90 kr/kg",
      volume: "Ca 1,2 kg",
      comparePrice: null,
      limit: "Max 3 förp./hushåll",
    });
    expect(named("Zucchini").offer).toBe("6,90 kr/st");
  });

  it("marks a price that needs Lidl Plus as a member offer", () => {
    expect(named("Bananer", true)).toMatchObject({ offer: "14,90 kr/kg", memberOnly: true });
    expect(offers().filter((o) => o.title === "Bananer")).toHaveLength(1);
  });

  it("gives a product with both a price for everyone and a Lidl Plus price as two offers", () => {
    const both = offers().filter((o) => o.title === "Färskost");
    expect(both.map((o) => o.memberOnly)).toEqual([false, true]);
    expect(new Set(both.map((o) => o.key)).size).toBe(2);
  });

  it("uses the page's dates for a product that carries none", () => {
    const html = `<div data-grid-data="${JSON.stringify({ productId: 1, title: "Kaffe", price: { price: 39.9 } }).replace(/"/g, "&quot;")}">`;
    expect(parseLidlOffers(html, WEEK)).toEqual([expect.objectContaining({ title: "Kaffe", offer: "39,90 kr/st", validFrom: "2026-11-16", validTo: "2026-11-22" })]);
  });

  it("skips what has no price or cannot be read, and pictures from elsewhere", () => {
    const item = (data: unknown) => `<div data-grid-data="${JSON.stringify(data).replace(/"/g, "&quot;")}">`;
    const html = [
      item({ productId: 1, title: "Utan pris", price: {} }),
      '<div data-grid-data="{not json">',
      item({ productId: 2, title: "Kaffe", price: { price: 10 }, image: "https://evil.example/assets/x.png" }),
    ].join("");
    expect(parseLidlOffers(html, WEEK)).toEqual([expect.objectContaining({ title: "Kaffe", offer: "10 kr/st", image: null })]);
  });

  it("matches everyday titles to the register", () => {
    expect(productKeyFor(named("Broccoli"))).not.toBeNull();
    expect(productKeyFor(named("Bananer", true))).not.toBeNull();
  });
});
