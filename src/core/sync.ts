import { applyOp, emptyList, type ListState, type Op } from "./ops";

/** A group of ops made together on one device. The id makes retries safe. */
export interface Batch {
  id: string;
  ops: Op[];
}

export interface SyncRequest {
  /** The newest version this device has. */
  since: number;
  /** Changes made on this device that the server has not confirmed. */
  batches: Batch[];
}

export interface SyncResponse {
  version: number;
  /** Present when the server has something newer than `since`. */
  state?: ListState;
  /** The list was deleted for everyone. */
  deleted?: boolean;
}

/** What a device shows: what the server last confirmed, plus its own unconfirmed changes on top. */
export function withPending(base: ListState | null, outbox: readonly Batch[]): ListState {
  return outbox.flatMap((b) => b.ops).reduce(applyOp, base ?? emptyList());
}

export const SLUG_PATTERN = /^[A-Za-z0-9]{16,64}$/;
