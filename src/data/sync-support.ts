import { COLLECTION_NAMES, type CollectionName, type Collections } from "@/domain/types";
import { getDb, table } from "./db";

/**
 * Primitives for the sync client (push-then-pull, last-write-wins on `updatedAt`).
 * Nothing here talks to the network.
 */

export type DirtyBatch = { [K in CollectionName]?: Collections[K][] };

/** Every locally changed record (including soft deletes), grouped by collection. */
export async function getDirty(): Promise<DirtyBatch> {
  const db = getDb();
  const rows = await db.dirty.toArray();
  const out: DirtyBatch = {};
  for (const name of COLLECTION_NAMES) {
    const ids = rows.filter((r) => r.collection === name).map((r) => r.id);
    if (ids.length === 0) continue;
    const records = (await table(name).bulkGet(ids)).filter(
      (r): r is NonNullable<typeof r> => r !== undefined,
    );
    if (records.length > 0) (out as Record<string, unknown[]>)[name] = records;
  }
  return out;
}

/** Number of records waiting to be pushed. */
export async function countDirty(): Promise<number> {
  return getDb().dirty.count();
}

/**
 * Clear the dirty flag for records the server acknowledged. A flag is only cleared when the
 * record's current `updatedAt` equals the one that was pushed, so edits made while a push was in
 * flight stay dirty and go out next time.
 */
export async function markClean<C extends CollectionName>(
  collection: C,
  ids: string[],
  updatedAtById: Record<string, number>,
): Promise<void> {
  const db = getDb();
  const t = table(collection);
  await db.transaction("rw", t, db.dirty, async () => {
    for (const id of ids) {
      const pushed = updatedAtById[id];
      if (pushed === undefined) continue;
      const current = await t.get(id);
      if (!current || current.updatedAt === pushed) {
        await db.dirty.delete([collection, id]);
      }
    }
  });
}

/**
 * Apply records pulled from the server. Last write wins on `updatedAt`: a remote record replaces
 * the local one only when it is strictly newer (or the local one is missing). Never marks dirty;
 * when a remote record wins, any pending local dirty flag for it is dropped because the local
 * change has been superseded. Returns the number of records written.
 */
export async function applyRemote<C extends CollectionName>(
  collection: C,
  records: Collections[C][],
): Promise<number> {
  if (records.length === 0) return 0;
  const db = getDb();
  const t = table(collection);
  return db.transaction("rw", t, db.dirty, async () => {
    const locals = await t.bulkGet(records.map((r) => r.id));
    const winners: Collections[C][] = [];
    records.forEach((remote, i) => {
      const local = locals[i];
      if (!local || remote.updatedAt > local.updatedAt) winners.push(remote);
    });
    if (winners.length === 0) return 0;
    await t.bulkPut(winners);
    await db.dirty.bulkDelete(winners.map((r) => [collection, r.id] as [CollectionName, string]));
    return winners.length;
  });
}

/** True when any collection holds at least one record (deleted ones included). */
export async function hasAnyData(): Promise<boolean> {
  for (const name of COLLECTION_NAMES) {
    if ((await table(name).count()) > 0) return true;
  }
  return false;
}
