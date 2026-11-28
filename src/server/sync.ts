import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { CollectionName } from "@/domain/types";
import { requireDb, type Database, type Tx } from "./db";
import { syncEpoch, syncRecords } from "./db/schema";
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
 * Request:  { cursor: number, changes?: { [collection]: Record[] }, userId?: string, epoch?: string }
 * Response: { cursor, changes, accepted, hasMore, userId, epoch, cursorReset? }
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
 * - `cursorReset: true` when the cursor does not belong to this database: the client's `epoch`
 *   differs from the server's (a new or reset database), or the cursor is beyond the account's
 *   highest stored `seq` (data lost, e.g. an older backup restored). The page starts from zero
 *   and the client re-pushes everything it has.
 * - At most `SYNC_LIMITS.maxStoredRecords` records per account (413 beyond).
 */

export const SYNC_LIMITS = {
  maxBodyBytes: 5_000_000,
  maxRecords: 1_000,
  /** Records (live and soft-deleted) one account may store. Decades of daily logging fit. */
  maxStoredRecords: 250_000,
} as const;

const requestSchema = z.strictObject({
  cursor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  changes: z.unknown().optional(),
  userId: z.string().min(1).max(128).optional(),
  /** The epoch the client's cursor belongs to (from a previous response). */
  epoch: z.string().min(1).max(64).optional(),
});

export interface SyncResponse {
  cursor: number;
  changes: ChangeSet;
  accepted: RecordRef[];
  hasMore: boolean;
  userId: string;
  /** This database's sync epoch; the client sends it back with its cursor. */
  epoch?: string;
  /**
   * Present (true) when the request's cursor does not point into this database's data (another
   * epoch, or beyond anything the account has stored). This page starts from zero; the client
   * must mark all its local records dirty and push them again.
   */
  cursorReset?: true;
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

  const incoming = Object.values(changes).reduce((n, list) => n + (list?.length ?? 0), 0);
  const epoch = await currentEpoch(db);

  return db.transaction(async (tx) => {
    await lockUser(tx, userId);
    const stats = await userStats(tx, userId, incoming > 0);
    // Per-account storage ceiling (abuse guard; far above any real logging history).
    if (incoming > 0 && stats.count + incoming > SYNC_LIMITS.maxStoredRecords) {
      throw new HttpError(413, "payload_too_large", {
        message: `This account has reached the sync limit of ${SYNC_LIMITS.maxStoredRecords.toLocaleString("en-US")} records.`,
        maxRecords: SYNC_LIMITS.maxStoredRecords,
      });
    }
    // The cursor does not point into this database's data: another epoch (a new or reset
    // database), or a cursor beyond anything this account has ever stored (data lost, e.g. an
    // older backup restored). Pull from zero and tell the client to push everything again, so
    // its records are not silently stranded as "already synced".
    const cursorReset =
      cursor > 0 && ((parsed.data.epoch !== undefined && epoch !== null && parsed.data.epoch !== epoch) || cursor > stats.maxSeq);
    const from = cursorReset ? 0 : cursor;
    const { accepted, rejected, acceptedSeqs } = await applyChangeSet(tx, userId, changes);
    const page = await pullPage(tx, userId, from, acceptedSeqs);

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

    return {
      cursor: page.cursor,
      changes: page.changes,
      accepted,
      hasMore: page.hasMore,
      userId,
      ...(epoch ? { epoch } : {}),
      ...(cursorReset ? { cursorReset: true as const } : {}),
    };
  });
}

/**
 * This database's sync epoch (`sync_epoch`, created by migration 0004; recreated if the row is
 * missing). `null` if the table does not exist yet (migrations pending): sync then relies on
 * the cursor check alone. Read outside the sync transaction so a missing table cannot abort it.
 */
export async function currentEpoch(db: Database = requireDb()): Promise<string | null> {
  try {
    const [row] = await db.select({ epoch: syncEpoch.epoch }).from(syncEpoch).where(eq(syncEpoch.id, 1)).limit(1);
    if (row) return row.epoch;
    await db
      .insert(syncEpoch)
      .values({ id: 1, epoch: randomUUID(), createdAt: Date.now() })
      .onConflictDoNothing();
    const [created] = await db.select({ epoch: syncEpoch.epoch }).from(syncEpoch).where(eq(syncEpoch.id, 1)).limit(1);
    return created?.epoch ?? null;
  } catch (error) {
    if ((error as { code?: string }).code === "42P01" || (error as { cause?: { code?: string } }).cause?.code === "42P01") {
      return null;
    }
    throw error;
  }
}

/** Highest `seq` the user has stored (0 for none), and optionally their record count. */
async function userStats(tx: Tx, userId: string, withCount: boolean): Promise<{ maxSeq: number; count: number }> {
  const [row] = await tx
    .select({
      maxSeq: sql<string | null>`max(${syncRecords.seq})`,
      count: withCount ? sql<string>`count(*)` : sql<string>`0`,
    })
    .from(syncRecords)
    .where(eq(syncRecords.userId, userId));
  return { maxSeq: Number(row?.maxSeq ?? 0), count: Number(row?.count ?? 0) };
}
