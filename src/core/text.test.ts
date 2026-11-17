import { describe, expect, it } from "vitest";
import { fold, norm, parseText, tokenize } from "./text";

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
