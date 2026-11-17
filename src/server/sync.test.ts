import { beforeAll, describe, expect, it } from "vitest";
import type { Op } from "@/core/ops";
import type { Item } from "@/core/types";
import { createLocal, type Db } from "@/db";
import { unmatched } from "@/db/schema";
import { deleteList, syncList } from "./sync";

let db: Db;
beforeAll(async () => {
  db = await createLocal();
});

let n = 0;
const slug = () => `testlist${String(++n).padStart(14, "0")}`;
const item = (id: string, text: string, extra: Partial<Item> = {}): Item => ({
  id,
  text,
  prio: 2,
  cat: null,
  pinned: false,
  tagIds: [],
  bought: null,
  ...extra,
});
const put = (...items: Item[]): Op => ({ type: "putItems", items });

describe("syncList", () => {
  it("reports an unknown list as empty without creating it", async () => {
    expect(await syncList(db, slug(), { since: 0, batches: [] })).toEqual({ version: 0 });
  });

  it("applies changes and returns the new state", async () => {
    const s = slug();
    const r = await syncList(db, s, { since: 0, batches: [{ id: "b1", ops: [put(item("a", "Mjölk"))] }] });
    expect(r.version).toBe(1);
    expect(r.state?.items.map((i) => i.text)).toEqual(["Mjölk"]);
  });

  it("answers a poll with just the version when nothing is new", async () => {
    const s = slug();
    await syncList(db, s, { since: 0, batches: [{ id: "b1", ops: [put(item("a", "Mjölk"))] }] });
    expect(await syncList(db, s, { since: 1, batches: [] })).toEqual({ version: 1 });
    expect((await syncList(db, s, { since: 0, batches: [] })).state?.items).toHaveLength(1);
  });

  it("answers a check without taking a lock or creating the list", async () => {
    const s = slug();
    // A check on a list nobody has written to must not bring it into existence.
    expect(await syncList(db, s, { since: 3, batches: [] })).toEqual({ version: 0 });
    expect(await syncList(db, s, { since: 0, batches: [] })).toEqual({ version: 0 });
    await syncList(db, s, { since: 0, batches: [{ id: "b1", ops: [put(item("a", "Mjölk"))] }] });
    // Behind: gets the list. Up to date: gets only the version.
    expect((await syncList(db, s, { since: 0, batches: [] })).state?.items).toHaveLength(1);
    expect(await syncList(db, s, { since: 1, batches: [] })).toEqual({ version: 1 });
  });

  it("merges changes from two devices", async () => {
    const s = slug();
    await syncList(db, s, { since: 0, batches: [{ id: "phone-1", ops: [put(item("a", "Mjölk"))] }] });
    // The laptop has not seen the phone's item yet.
    const r = await syncList(db, s, { since: 0, batches: [{ id: "laptop-1", ops: [put(item("b", "Bröd"))] }] });
    expect(r.version).toBe(2);
    expect(r.state?.items.map((i) => i.text)).toEqual(["Mjölk", "Bröd"]);
  });

  it("does not apply a retried batch twice", async () => {
    const s = slug();
    const at = "2026-11-17T17:42:00Z";
    const batch = { id: "b1", ops: [{ type: "putItems", items: [item("a", "Mjölk")], added: true, at } as Op] };
    await syncList(db, s, { since: 0, batches: [batch] });
    // The response was lost on the way; the device sends the same batch again.
    const again = await syncList(db, s, { since: 0, batches: [batch] });
    expect(again.version).toBe(1);
    expect(again.state?.purchases.mjölk.count).toBe(1);
  });

  it("rejects malformed input and bad slugs", async () => {
    await expect(syncList(db, "short", { since: 0, batches: [] })).rejects.toMatchObject({ status: 404 });
    await expect(syncList(db, slug(), { nope: true })).rejects.toMatchObject({ status: 400 });
    await expect(
      syncList(db, slug(), { since: 0, batches: [{ id: "x", ops: [{ type: "dropEverything" }] }] }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("refuses a list that grows too large", async () => {
    const big = Array.from({ length: 400 }, (_, i) => item(`i${i}`, "x".repeat(700)));
    await expect(syncList(db, slug(), { since: 0, batches: [{ id: "b", ops: [put(...big)] }] })).rejects.toMatchObject({
      status: 413,
    });
  });

  it("tells every device when a list is deleted, and stops accepting changes", async () => {
    const s = slug();
    await syncList(db, s, { since: 0, batches: [{ id: "b1", ops: [put(item("a", "Mjölk"))] }] });
    await deleteList(db, s);
    expect(await syncList(db, s, { since: 1, batches: [] })).toMatchObject({ deleted: true });
    const late = await syncList(db, s, { since: 1, batches: [{ id: "b2", ops: [put(item("b", "Bröd"))] }] });
    expect(late).toMatchObject({ deleted: true });
    expect(late.state).toBeUndefined();
  });

  it("tallies texts the register does not know, with the department chosen", async () => {
    const s = slug();
    const learn: Op = { type: "learn", text: "Grillhandske", cat: "hushall" };
    await syncList(db, s, { since: 0, batches: [{ id: "b1", ops: [put(item("a", "Grillhandske", { cat: "hushall" })), learn] }] });
    await syncList(db, slug(), { since: 0, batches: [{ id: "b1", ops: [learn, put(item("m", "Mjölk"))] }] });
    await syncList(db, slug(), { since: 0, batches: [{ id: "b1", ops: [put(item("z", "Grillhandske", { cat: "okand" }))] }] });

    const rows = await db.select().from(unmatched);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ normText: "grillhandske", count: 3, pickedCats: { hushall: 2 } });
  });
});
