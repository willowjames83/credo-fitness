import { and, asc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import {
  COLLECTION_NAMES,
  SINGLETON_ID,
  type CollectionName,
  type Collections,
  type UserData,
} from "@/domain/types";
import { isCollectionName, validateRecord, type RecordIssue } from "@/data/schemas";
import { requireDb, type Database, type Tx } from "./db";
import { syncRecords, user } from "./db/schema";
import { dedupeByLww } from "./lww";

/**
 * Server-side access to a user's synced records. Every function takes the user id from the
 * caller's session (`requireUser()`), never from the request body, and every query is scoped
 * by it.
 *
 * Writes (`writeRecords`, and `POST /api/sync` through `syncForUser`) all take the same path:
 * validate against `src/data/schemas.ts` → per-user advisory lock → last-write-wins upsert that
 * stamps a fresh global `seq` on every stored row. Records written here reach the user's devices
 * on their next sync.
 */

/** Records per collection, as sent by a client or a server-side writer. */
export type ChangeSet = { [K in CollectionName]?: Collections[K][] };
/** Untrusted input of the same shape (validated before anything is written). */
export type UnvalidatedChangeSet = Partial<Record<string, unknown[]>>;

export interface RecordRef {
  collection: CollectionName;
  id: string;
  updatedAt: number;
}

export interface WriteResult {
  /** Incoming versions that were stored (the server now holds exactly these). */
  accepted: RecordRef[];
  /** Incoming versions that lost to a newer-or-equal server row (left unchanged). */
  rejected: RecordRef[];
}

/** Hard limits for one write batch (the sync endpoint uses the same ones). */
export const WRITE_LIMITS = {
  maxRecords: 1_000,
} as const;

/** A record failed validation; nothing in the batch was written. */
export class RecordValidationError extends Error {
  constructor(readonly issue: RecordIssue) {
    super(`Invalid ${issue.collection} record at ${issue.path.join(".") || "(root)"}: ${issue.message}`);
    this.name = "RecordValidationError";
  }
}

/** The batch is malformed (unknown collection, not an array, too many records). */
export class ChangeSetError extends Error {
  constructor(
    message: string,
    readonly path: (string | number)[] = [],
  ) {
    super(message);
    this.name = "ChangeSetError";
  }
}

/**
 * Validate an untrusted change set. Throws `ChangeSetError` or `RecordValidationError` on the
 * first problem; returns typed, schema-parsed records otherwise.
 */
export function validateChangeSet(changes: unknown, maxRecords: number = WRITE_LIMITS.maxRecords): ChangeSet {
  if (changes === undefined || changes === null) return {};
  if (typeof changes !== "object" || Array.isArray(changes)) {
    throw new ChangeSetError("changes must be an object keyed by collection", ["changes"]);
  }
  const out: Record<string, unknown[]> = {};
  let total = 0;
  for (const [name, records] of Object.entries(changes as Record<string, unknown>)) {
    if (!isCollectionName(name)) throw new ChangeSetError(`unknown collection "${name.slice(0, 64)}"`, ["changes", name.slice(0, 64)]);
    if (!Array.isArray(records)) throw new ChangeSetError("expected an array of records", ["changes", name]);
    total += records.length;
    if (total > maxRecords) throw new ChangeSetError(`too many records (max ${maxRecords} per request)`, ["changes"]);
    out[name] = records.map((record, index) => {
      const result = validateRecord(name, record, index);
      if (!result.ok) throw new RecordValidationError(result.issue);
      return result.record;
    });
  }
  return out as ChangeSet;
}

/** Serialise all writers of one user for the rest of the transaction (see `sync_seq`). */
export async function lockUser(tx: Tx | Database, userId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`);
}

/**
 * Apply a validated change set inside an open transaction (the caller must hold `lockUser`).
 * Returns what was stored and the `seq` of each stored row.
 */
export async function applyChangeSet(
  tx: Tx,
  userId: string,
  changes: ChangeSet,
): Promise<WriteResult & { acceptedSeqs: Set<number> }> {
  const accepted: RecordRef[] = [];
  const rejected: RecordRef[] = [];
  const acceptedSeqs = new Set<number>();

  for (const collection of COLLECTION_NAMES) {
    const incoming = changes[collection] as Collections[CollectionName][] | undefined;
    if (!incoming || incoming.length === 0) continue;
    const records = dedupeByLww(incoming);

    // Batches keep each statement well under Postgres' parameter limit.
    for (let i = 0; i < records.length; i += 500) {
      const batch = records.slice(i, i + 500);
      const stored = await tx
        .insert(syncRecords)
        .values(
          batch.map((r) => ({
            userId,
            collection,
            id: r.id,
            data: r as unknown as Record<string, unknown>,
            updatedAt: r.updatedAt,
            deletedAt: r.deletedAt ?? null,
          })),
        )
        .onConflictDoUpdate({
          target: [syncRecords.userId, syncRecords.collection, syncRecords.id],
          set: {
            data: sql`excluded.data`,
            updatedAt: sql`excluded.updated_at`,
            deletedAt: sql`excluded.deleted_at`,
            seq: sql`nextval('sync_seq')`,
          },
          // Last write wins; ties keep the server row (see lww.ts).
          setWhere: sql`${syncRecords.updatedAt} < excluded.updated_at`,
        })
        .returning({ id: syncRecords.id, seq: syncRecords.seq });

      const storedIds = new Map(stored.map((s) => [s.id, s.seq]));
      for (const r of batch) {
        const ref = { collection, id: r.id, updatedAt: r.updatedAt };
        const seq = storedIds.get(r.id);
        if (seq !== undefined) {
          accepted.push(ref);
          acceptedSeqs.add(seq);
        } else {
          rejected.push(ref);
        }
      }
    }
  }
  return { accepted, rejected, acceptedSeqs };
}

/**
 * Validate and store records for a user with the same last-write-wins + `seq` path as
 * `POST /api/sync`. Use it for server-side writes (MCP tools, AI plans, imports).
 *
 * Stamp `updatedAt` with the current time (`Date.now()`) on records you change, or they will
 * lose to the devices' copies. Throws `RecordValidationError` / `ChangeSetError` (nothing
 * written) on invalid input.
 */
export async function writeRecords(
  userId: string,
  changes: ChangeSet | UnvalidatedChangeSet,
  db: Database = requireDb(),
): Promise<WriteResult> {
  const valid = validateChangeSet(changes);
  return db.transaction(async (tx) => {
    await lockUser(tx, userId);
    const { accepted, rejected } = await applyChangeSet(tx, userId, valid);
    return { accepted, rejected };
  });
}

/** Every live (not soft-deleted) record of one collection. */
export async function readCollection<C extends CollectionName>(
  userId: string,
  collection: C,
  db: Database = requireDb(),
): Promise<Collections[C][]> {
  const rows = await db
    .select({ data: syncRecords.data })
    .from(syncRecords)
    .where(
      and(eq(syncRecords.userId, userId), eq(syncRecords.collection, collection), isNull(syncRecords.deletedAt)),
    );
  return rows.map((r) => r.data as unknown as Collections[C]);
}

/** One live record by id, or null. */
export async function readRecord<C extends CollectionName>(
  userId: string,
  collection: C,
  id: string,
  db: Database = requireDb(),
): Promise<Collections[C] | null> {
  const rows = await db
    .select({ data: syncRecords.data })
    .from(syncRecords)
    .where(
      and(
        eq(syncRecords.userId, userId),
        eq(syncRecords.collection, collection),
        eq(syncRecords.id, id),
        isNull(syncRecords.deletedAt),
      ),
    )
    .limit(1);
  return (rows[0]?.data as unknown as Collections[C] | undefined) ?? null;
}

const USER_DATA_COLLECTIONS = COLLECTION_NAMES.filter((c) => c !== "coachMessages");

/**
 * The user's synced data as the domain's `UserData` (soft-deleted records excluded), ready for
 * the scoring and engine functions in `src/domain`. Coach messages are not part of `UserData`;
 * read them with `readCollection(userId, "coachMessages")`.
 */
export async function readUserData(userId: string, db: Database = requireDb()): Promise<UserData> {
  const rows = await db
    .select({ collection: syncRecords.collection, id: syncRecords.id, data: syncRecords.data })
    .from(syncRecords)
    .where(
      and(
        eq(syncRecords.userId, userId),
        isNull(syncRecords.deletedAt),
        inArray(syncRecords.collection, USER_DATA_COLLECTIONS),
      ),
    );
  const out: UserData = {
    profile: null,
    preferences: null,
    gymProfiles: [],
    programs: [],
    programState: null,
    workouts: [],
    customExercises: [],
    exerciseSettings: [],
    cardioSessions: [],
    mobilitySessions: [],
    benchmarkResults: [],
    proteinEntries: [],
    proteinPresets: [],
    bodyMetrics: [],
  };
  const lists = out as unknown as Record<string, unknown[] | unknown>;
  for (const row of rows) {
    if (row.collection === "profile" || row.collection === "preferences" || row.collection === "programState") {
      if (row.id === SINGLETON_ID) lists[row.collection] = row.data;
      continue;
    }
    (lists[row.collection] as unknown[]).push(row.data);
  }
  return out;
}

/** Delete every synced record of a user (the account itself stays). */
export async function deleteAllUserData(userId: string, db: Database = requireDb()): Promise<number> {
  return db.transaction(async (tx) => {
    await lockUser(tx, userId);
    const deleted = await tx.delete(syncRecords).where(eq(syncRecords.userId, userId)).returning({ id: syncRecords.id });
    return deleted.length;
  });
}

/**
 * Delete the account and everything that belongs to it: synced records, sessions, credentials
 * (all reference `user.id` with `on delete cascade`; future tables must too).
 */
export async function deleteAccount(userId: string, db: Database = requireDb()): Promise<void> {
  await db.transaction(async (tx) => {
    await lockUser(tx, userId);
    await tx.delete(syncRecords).where(eq(syncRecords.userId, userId));
    await tx.delete(user).where(eq(user.id, userId));
  });
}

// ───────────────────────────── pull ─────────────────────────────

export interface PullPage {
  changes: ChangeSet;
  /** Seq of the last row examined; pass it back as the next cursor. */
  cursor: number;
  hasMore: boolean;
  count: number;
}

export const PULL_LIMITS = {
  maxRows: 500,
  /** Approximate JSON budget for one page. A single larger row still goes out on its own. */
  maxBytes: 2_000_000,
} as const;

/**
 * Rows of a user with `seq > cursor`, oldest first, up to the page limits. Rows whose seq is in
 * `skipSeqs` (the caller's own accepted writes) advance the cursor but are not returned.
 */
export async function pullPage(
  tx: Tx | Database,
  userId: string,
  cursor: number,
  skipSeqs: ReadonlySet<number> = new Set(),
  limits: { maxRows: number; maxBytes: number } = PULL_LIMITS,
): Promise<PullPage> {
  const rows = await tx
    .select({ collection: syncRecords.collection, data: syncRecords.data, seq: syncRecords.seq })
    .from(syncRecords)
    .where(and(eq(syncRecords.userId, userId), gt(syncRecords.seq, cursor)))
    .orderBy(asc(syncRecords.seq))
    .limit(limits.maxRows + 1);

  const changes: Record<string, unknown[]> = {};
  let next = cursor;
  let bytes = 0;
  let count = 0;
  let hasMore = rows.length > limits.maxRows;
  const page = rows.slice(0, limits.maxRows);
  for (let i = 0; i < page.length; i++) {
    const row = page[i]!;
    if (!skipSeqs.has(row.seq)) {
      const size = JSON.stringify(row.data).length;
      if (count > 0 && bytes + size > limits.maxBytes) {
        hasMore = true;
        break;
      }
      bytes += size;
      count++;
      (changes[row.collection] ??= []).push(row.data);
    }
    next = row.seq;
  }
  return { changes: changes as ChangeSet, cursor: next, hasMore, count };
}

/** Current server versions of specific records (live or deleted), for conflict answers. */
export async function readRefs(tx: Tx | Database, userId: string, refs: RecordRef[]): Promise<ChangeSet> {
  const out: Record<string, unknown[]> = {};
  const byCollection = new Map<CollectionName, string[]>();
  for (const r of refs) byCollection.set(r.collection, [...(byCollection.get(r.collection) ?? []), r.id]);
  for (const [collection, ids] of byCollection) {
    const rows = await tx
      .select({ data: syncRecords.data })
      .from(syncRecords)
      .where(
        and(eq(syncRecords.userId, userId), eq(syncRecords.collection, collection), inArray(syncRecords.id, ids)),
      );
    out[collection] = rows.map((r) => r.data);
  }
  return out as ChangeSet;
}
