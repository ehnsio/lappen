import { beforeAll, describe, expect, it } from "vitest";
import { createLocal, type Db } from "@/db";
import { deals, stores } from "@/db/schema";
import { fetchedThisWeek, pathsFetchedThisWeek } from "./deals";

let db: Db;

beforeAll(async () => {
  db = await createLocal();
});

const DAY = 24 * 60 * 60 * 1000;
/** Eight days back is always before this week's Monday. */
const lastWeek = () => new Date(Date.now() - 8 * DAY);

const deal = (storeId: string, scrapedAt: Date) => ({
  storeId,
  chain: "Hemköp",
  title: "Mjölk",
  offer: "2 för 30 kr",
  validFrom: "2026-01-01",
  validTo: "2026-01-07",
  scrapedAt,
});

const store = (id: string, chain: string, offersAt: Date | null) => ({ id, chain, name: id, path: `${id}-path`, offersAt });

describe("what this week's import already fetched", () => {
  it("knows a chain fetched this week from one fetched last week, or never", async () => {
    await db.insert(deals).values([deal("hemkop", new Date()), deal("willys", lastWeek())]);
    expect(await fetchedThisWeek(db, "hemkop")).toBe(true);
    expect(await fetchedThisWeek(db, "willys")).toBe(false);
    expect(await fetchedThisWeek(db, "lidl")).toBe(false);
  });

  it("lists the stores of a chain read this week, by page path", async () => {
    await db
      .insert(stores)
      .values([
        store("ica-1", "ICA", new Date()),
        store("ica-2", "ICA", lastWeek()),
        store("ica-3", "ICA", null),
        store("coop-1", "Coop", new Date()),
      ]);
    expect([...(await pathsFetchedThisWeek(db, "ICA"))]).toEqual(["ica-1-path"]);
    expect([...(await pathsFetchedThisWeek(db, "Coop"))]).toEqual(["coop-1-path"]);
  });
});
