import { z } from "zod";
import type { CollectionName } from "@/domain/types";
import { requireDb, type Database } from "./db";
import { HttpError } from "./http";
import {
  ChangeSetError,
  RecordValidationError,
  applyChangeSet,
  lockUser,
  pullPage,
  readRefs,
  validateChangeSet,
  type ChangeSet,
  type RecordRef,
} from "./records";

/**
 * The sync protocol (`POST /api/sync`), independent of HTTP so it can be tested directly.
 *
 * Request:  { cursor: number, changes?: { [collection]: Record[] }, userId?: string }
 * Response: { cursor, changes, accepted, hasMore, userId }
 *
 * - `userId` (optional) is the account the client believes it is syncing; a mismatch with the
 *   session answers 409 `user_mismatch` before anything is read or written, so a device can never
 *   push one account's local data into another.
 * - One transaction: validate everything (400 on the first bad record, nothing written), take the
 *   per-user lock, last-write-wins upsert with fresh `seq`s, then read the pull page.
 * - `changes` holds every row with `seq > cursor` (paged; `hasMore` asks for another call with
 *   the returned cursor), minus the rows this request just stored, plus the server version of
 *   every pushed record that lost (so the client converges on it).
 * - `accepted` lists the pushed versions the server stored; the client marks those clean.
 */

export const SYNC_LIMITS = {
  maxBodyBytes: 5_000_000,
  maxRecords: 1_000,
} as const;

const requestSchema = z.strictObject({
  cursor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  changes: z.unknown().optional(),
  userId: z.string().min(1).max(128).optional(),
});

export interface SyncResponse {
  cursor: number;
  changes: ChangeSet;
  accepted: RecordRef[];
  hasMore: boolean;
  userId: string;
}

export async function syncForUser(
  userId: string,
  body: unknown,
  db: Database = requireDb(),
): Promise<SyncResponse> {
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new HttpError(400, "invalid_request", {
      path: issue?.path.map(String) ?? [],
      message: issue?.message ?? "invalid request",
    });
  }
  const { cursor, changes: rawChanges, userId: expected } = parsed.data;
  if (expected !== undefined && expected !== userId) {
    throw new HttpError(409, "user_mismatch", {
      message: "This device's data belongs to a different account.",
    });
  }

  let changes: ChangeSet;
  try {
    changes = validateChangeSet(rawChanges, SYNC_LIMITS.maxRecords);
  } catch (error) {
    if (error instanceof RecordValidationError) {
      throw new HttpError(400, "invalid_record", { ...error.issue, path: error.issue.path });
    }
    if (error instanceof ChangeSetError) {
      throw new HttpError(400, "invalid_request", { path: error.path.map(String), message: error.message });
    }
    throw error;
  }

  return db.transaction(async (tx) => {
    await lockUser(tx, userId);
    const { accepted, rejected, acceptedSeqs } = await applyChangeSet(tx, userId, changes);
    const page = await pullPage(tx, userId, cursor, acceptedSeqs);

    // The client's losing versions: send the server's copy back, even if it is behind the cursor.
    if (rejected.length > 0) {
      const winners = await readRefs(tx, userId, rejected);
      const out = page.changes as Record<string, { id: string }[]>;
      for (const [collection, rows] of Object.entries(winners) as [CollectionName, { id: string }[]][]) {
        const list = (out[collection] ??= []);
        const seen = new Set(list.map((r) => r.id));
        for (const row of rows) if (!seen.has(row.id)) list.push(row);
      }
    }

    return { cursor: page.cursor, changes: page.changes, accepted, hasMore: page.hasMore, userId };
  });
}
