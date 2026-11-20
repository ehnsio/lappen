import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { ShelfProduct } from "@/core/types";
import { allow, MAX_HITS, pickProducts, shelfPrices } from "./prices";

const willys = readFileSync("src/scraper/fixtures/willys-search.json", "utf8");
const answer = (body: string, status = 200) => vi.fn(async () => new Response(body, { status })) as unknown as typeof fetch;
const product = (title: string, value: number, unit = "kg", brand: string | null = null): Omit<ShelfProduct, "storeId"> => ({
  title,
  brand,
  volume: null,
  price: "10 kr",
  comparePrice: { value, unit },
  image: null,
});

describe("shelfPrices", () => {
  it("asks the store's search once and keeps what the search was for", async () => {
    const fetcher = answer(willys);
    const found = await shelfPrices("willys", "kvarg", fetcher);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fetcher).mock.calls[0][0]).toBe("https://www.willys.se/search?q=kvarg&size=100&page=0&sort=compareprice%3Aasc");
    // Skyr and cottage cheese came with the answer, and are not kvarg.
    expect(found.map((p) => p.title)).toEqual([
      "Naturell Yoghurtkvarg 1,7%",
      "Naturell Kvarg 0,3%",
      "Blåbär Vanilj Yoghurtkvarg 1,5%",
      "Vanilj Yoghurtkvarg 1,5%",
      "Naturell Kvarg 0,2%",
      "Naturell Kesella Kvarg 7%",
    ]);
    expect(found.every((p) => p.storeId === "willys")).toBe(true);
    // Every word searched for has to be there.
    expect((await shelfPrices("willys", "kvarg eldorado", answer(willys))).map((p) => p.brand)).toEqual(["Eldorado"]);
  });

  it("says so when the store does not answer, or answers something else", async () => {
    await expect(shelfPrices("willys", "kvarg", answer("Forbidden", 403))).rejects.toMatchObject({ status: 502 });
    await expect(shelfPrices("willys", "kvarg", answer("<html>"))).rejects.toMatchObject({ status: 502 });
    const down = vi.fn(async () => {
      throw new Error("timeout");
    }) as unknown as typeof fetch;
    await expect(shelfPrices("hemkop", "kvarg", down)).rejects.toMatchObject({ status: 502 });
  });

  it("only asks the stores that have a search to ask", async () => {
    const fetcher = answer(willys);
    await expect(shelfPrices("ica-1004599", "kvarg", fetcher)).rejects.toMatchObject({ status: 400 });
    await expect(shelfPrices("lidl", "kvarg", fetcher)).rejects.toMatchObject({ status: 400 });
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("pickProducts", () => {
  it("lists what is priced like most of the hits first: coffee by the kilo before capsules by the piece", () => {
    const hits = pickProducts("willys", "kaffe", [
      product("Kaffekapslar", 3.13, "st"),
      product("Bryggkaffe", 99),
      product("Kaffe mellanrost", 89),
      product("Te", 50),
    ]);
    expect(hits.map((p) => p.title)).toEqual(["Kaffe mellanrost", "Bryggkaffe", "Kaffekapslar"]);
  });

  it("finds a brand, forgives a typo, and stops at a screenful", () => {
    expect(pickProducts("willys", "zoegas", [product("Kaffe", 120, "kg", "Zoégas"), product("Kaffe", 90, "kg", "Gevalia")])).toHaveLength(1);
    expect(pickProducts("willys", "kvrag", [product("Kvarg", 30)])).toHaveLength(1);
    const many = Array.from({ length: 40 }, (_, i) => product(`Kvarg ${i}`, 40 - i));
    const hits = pickProducts("willys", "kvarg", many);
    expect(hits).toHaveLength(MAX_HITS);
    expect(hits[0].comparePrice.value).toBe(1);
  });
});

describe("allow", () => {
  it("lets through so many in a while, and more once the while has passed", () => {
    const key = `test-${Math.random()}`;
    expect([1, 2, 3].map((t) => allow(key, 2, 1000, t))).toEqual([true, true, false]);
    expect(allow(key, 2, 1000, 1500)).toBe(true);
    // Each key is counted by itself.
    expect(allow(`${key}-other`, 2, 1000, 3)).toBe(true);
  });
});
