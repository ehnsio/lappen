import { describe, expect, it } from "vitest";
import { decodeCarried, encodeCarried, startUrl } from "./install";
import { slugFromLink } from "./sync";
import { fold, norm, parseText, shoppingDay, tokenize } from "./text";

describe("parseText", () => {
  it("keeps the text as written and capitalises it", () => {
    expect(parseText("  mjölk laktosfri, 2 l ")).toEqual({ text: "Mjölk laktosfri, 2 l", prio: 2 });
  });

  it("turns a trailing ! into Behövs nu", () => {
    expect(parseText("mjölk!")).toEqual({ text: "Mjölk", prio: 1 });
    expect(parseText("tvätmedel !!")).toEqual({ text: "Tvätmedel", prio: 1 });
  });

  it("accepts a leading ! too", () => {
    expect(parseText("! bröd")).toEqual({ text: "Bröd", prio: 1 });
  });

  it("leaves a ! in the middle alone", () => {
    expect(parseText("Yes! chips")).toEqual({ text: "Yes! chips", prio: 2 });
  });

  it("returns empty text for empty input", () => {
    expect(parseText("   ").text).toBe("");
    expect(parseText("!").text).toBe("");
  });
});

describe("fold", () => {
  it("removes accents but keeps å, ä and ö", () => {
    expect(fold("Crème Fraîche")).toBe("creme fraiche");
    expect(fold("Kycklingfilé")).toBe("kycklingfile");
    expect(fold("Müsli")).toBe("musli");
    expect(fold("Ägg Öl Blåbär")).toBe("ägg öl blåbär");
  });

  it("handles decomposed input", () => {
    expect(fold("ång")).toBe("ång");
  });
});

describe("norm", () => {
  it("gives the same key for the same words", () => {
    expect(norm("Grillkol, 2 säckar!")).toBe(norm("grillkol  säckar"));
  });
});

describe("tokenize", () => {
  it("drops numbers, punctuation and single letters", () => {
    expect(tokenize("Krosade tomater x2")).toEqual(["krosade", "tomater"]);
    expect(tokenize("Kycklingfile – en stor")).toEqual(["kycklingfile", "en", "stor"]);
  });
});

describe("shoppingDay", () => {
  it("runs from 04:00 to 04:00 Swedish time", () => {
    expect(shoppingDay("2026-11-17T02:59:00Z")).toBe("2026-11-16"); // 03:59 in Sweden
    expect(shoppingDay("2026-11-17T03:00:00Z")).toBe("2026-11-17"); // 04:00 in Sweden
    expect(shoppingDay("2026-11-17T22:30:00Z")).toBe("2026-11-17"); // 23:30 in Sweden
  });

  it("follows summer time", () => {
    expect(shoppingDay("2026-07-01T01:59:00Z")).toBe("2026-06-30"); // 03:59 in Sweden
    expect(shoppingDay("2026-07-01T02:00:00Z")).toBe("2026-07-01"); // 04:00 in Sweden
  });
});

describe("slugFromLink", () => {
  const slug = "abcDEF0123456789abcdef";
  it.each([
    [`https://lappen.example/l/${slug}`, slug],
    [`  https://lappen.example/l/${slug}?x=1  `, slug],
    [`Här är listan: https://lappen.example/l/${slug}.`, slug],
    [`/l/${slug}`, slug],
    [slug, slug],
  ])("%j → the list", (text, expected) => {
    expect(slugFromLink(text)).toBe(expected);
  });

  it.each(["", "mjölk", "https://lappen.example/kampanjer", "https://lappen.example/l/short"])("%j → nothing", (text) => {
    expect(slugFromLink(text)).toBeNull();
  });
});

describe("carrying lists into an installed app", () => {
  const slug = "abcDEF0123456789abcdef";
  const carried = { name: "Adin", lists: [{ slug, name: "Hemma" }, { slug: slug.toUpperCase(), name: "Stugan åäö" }] };

  it("survives the round trip through an address", () => {
    const url = new URL(startUrl(encodeCarried(carried)), "https://lappen.example");
    expect(url.pathname).toBe("/");
    expect(decodeCarried(url.searchParams.get("med"))).toEqual(carried);
  });

  it("is just the home page when there is nothing to carry", () => {
    expect(startUrl(null)).toBe("/");
    expect(startUrl(encodeCarried({ name: "", lists: [] }))).toBe("/");
  });

  it("ignores anything malformed, since the text comes from an address", () => {
    expect(decodeCarried("not json")).toBeNull();
    expect(decodeCarried('{"l":"nope"}')).toBeNull();
    expect(decodeCarried("x".repeat(5000))).toBeNull();
    expect(decodeCarried(JSON.stringify({ n: 5, l: [["short", "A"], [slug, "B"], [slug]] }))).toEqual({
      name: "",
      lists: [{ slug, name: "B" }],
    });
  });
});
