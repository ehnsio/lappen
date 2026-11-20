import { eq, sql } from "drizzle-orm";
import { applyOp, emptyList, type ListState, type Op } from "@/core/ops";
import { matcher } from "@/core/register";
import { SLUG_PATTERN, type SyncRequest, type SyncResponse } from "@/core/sync";
import { norm } from "@/core/text";
import type { Db } from "@/db";
import { lists, unmatched } from "@/db/schema";

/** Limits that keep one link from filling the database. */
const MAX_OPS = 500;
const MAX_STATE_BYTES = 256 * 1024;
const REMEMBERED_BATCHES = 50;

const OP_TYPES = new Set<Op["type"]>([
  "join",
  "setName",
  "setChain",
  "setStore",
  "putItems",
  "removeItems",
  "setText",
  "setBought",
  "setPrio",
  "setPinned",
  "setCat",
  "learn",
  "setPrice",
  "putTag",
  "removeTag",
  "setItemTag",
  "clearBought",
]);

export class SyncError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function parse(body: unknown): SyncRequest {
  const b = body as Partial<SyncRequest> | null;
  if (!b || typeof b.since !== "number" || !Array.isArray(b.batches)) {
    throw new SyncError(400, "Malformed request");
  }
  if (b.create !== undefined && typeof b.create !== "boolean") throw new SyncError(400, "Malformed request");
  let ops = 0;
  for (const batch of b.batches) {
    if (!batch || typeof batch.id !== "string" || !Array.isArray(batch.ops)) {
      throw new SyncError(400, "Malformed batch");
    }
    for (const op of batch.ops) {
      if (!op || !OP_TYPES.has(op.type)) throw new SyncError(400, "Unknown op");
    }
    ops += batch.ops.length;
  }
  if (ops > MAX_OPS) throw new SyncError(413, "Too many changes in one request");
  return b as SyncRequest;
}

/**
 * Applies a device's changes to a list and tells it what is new.
 * A list the server does not know is a 404, unless the device says it just made it.
 * The row lock means two devices writing at once are applied one after the other.
 */
export async function syncList(db: Db, slug: string, body: unknown): Promise<SyncResponse> {
  if (!SLUG_PATTERN.test(slug)) throw new SyncError(404, "No such list");
  const req = parse(body);
  const applied: Op[] = [];

  // Most requests are a device asking "anything new?". That needs no lock and, when
  // nothing is new, no more than the version: one small read.
  if (req.batches.length === 0) {
    const [head] = await db
      .select({ version: lists.version, deletedAt: lists.deletedAt })
      .from(lists)
      .where(eq(lists.slug, slug));
    if (!head) throw new SyncError(404, "No such list");
    if (head.deletedAt) return { version: head.version, deleted: true };
    if (head.version === req.since) return { version: head.version };
    const [row] = await db
      .select({ version: lists.version, state: lists.state })
      .from(lists)
      .where(eq(lists.slug, slug));
    if (!row) throw new SyncError(404, "No such list");
    return { version: row.version, state: row.state };
  }

  const response = await db.transaction(async (tx): Promise<SyncResponse> => {
    // Only the device that made the list may bring it into existence.
    if (req.create) await tx.insert(lists).values({ slug, state: emptyList() }).onConflictDoNothing();
    const [row] = await tx.select().from(lists).where(eq(lists.slug, slug)).for("update");
    if (!row) throw new SyncError(404, "No such list");
    if (row.deletedAt) return { version: row.version, deleted: true };

    let state: ListState = row.state;
    const recent = [...row.recentBatches];
    for (const batch of req.batches) {
      if (recent.includes(batch.id)) continue;
      try {
        state = batch.ops.reduce(applyOp, state);
      } catch {
        throw new SyncError(400, "Change could not be applied");
      }
      recent.push(batch.id);
      applied.push(...batch.ops);
    }

    if (applied.length === 0) {
      return row.version === req.since ? { version: row.version } : { version: row.version, state: row.state };
    }
    if (JSON.stringify(state).length > MAX_STATE_BYTES) throw new SyncError(413, "The list is too large");

    const version = row.version + 1;
    await tx
      .update(lists)
      .set({ state, version, recentBatches: recent.slice(-REMEMBERED_BATCHES), updatedAt: new Date() })
      .where(eq(lists.slug, slug));
    return { version, state };
  });

  // Best effort, outside the transaction: a failed tally must never fail a sync.
  await tallyUnmatched(db, applied).catch(() => {});
  return response;
}

/** Deletes a list for everyone who has the link. The row stays so that devices can tell. */
export async function deleteList(db: Db, slug: string): Promise<void> {
  if (!SLUG_PATTERN.test(slug)) throw new SyncError(404, "No such list");
  await db
    .update(lists)
    .set({ state: emptyList(), recentBatches: [], deletedAt: new Date(), updatedAt: new Date() })
    .where(eq(lists.slug, slug));
}

/**
 * Records texts the register does not know, with the department people chose,
 * so the register can be grown from real use.
 */
async function tallyUnmatched(db: Db, ops: Op[]): Promise<void> {
  const seen: { text: string; cat: string | null }[] = [];
  for (const op of ops) {
    if (op.type === "learn") seen.push({ text: op.text, cat: op.cat });
    else if (op.type === "putItems") {
      for (const item of op.items) if (item.cat === "okand") seen.push({ text: item.text, cat: null });
    }
  }
  for (const { text, cat } of seen) {
    const key = norm(text);
    if (!key || key.length > 80 || matcher.match(text)) continue;
    const picked = cat ? { [cat]: 1 } : {};
    await db
      .insert(unmatched)
      .values({ normText: key, source: "item", sampleText: text.slice(0, 80), pickedCats: picked })
      .onConflictDoUpdate({
        target: [unmatched.normText, unmatched.source],
        set: {
          count: sql`${unmatched.count} + 1`,
          lastSeen: new Date(),
          pickedCats: cat
            ? sql`jsonb_set(${unmatched.pickedCats}, ${`{${cat}}`}::text[], (coalesce((${unmatched.pickedCats}->>${cat})::int, 0) + 1)::text::jsonb)`
            : sql`${unmatched.pickedCats}`,
        },
      });
  }
}
