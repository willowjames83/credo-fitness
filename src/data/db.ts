import Dexie, { type Table } from "dexie";
import { COLLECTION_NAMES, type CollectionName, type Collections } from "@/domain/types";

/**
 * The local IndexedDB database — the source of truth for the UI.
 *
 * - One table per collection in `COLLECTION_NAMES`, named identically, primary key `id`.
 * - `dirty`: one row per locally changed record (compound key `[collection+id]`) that has not yet
 *   been acknowledged by the server. Records themselves stay exactly the `types.ts` shape.
 * - `meta`: small key/value store (sync cursor, device id, app flags).
 *
 * Only open in the browser: call `getDb()` from effects, event handlers and live queries.
 */

export interface DirtyRow {
  collection: CollectionName;
  id: string;
  /** `updatedAt` of the record when it was last changed locally. */
  updatedAt: number;
}

export interface MetaRow {
  key: string;
  value: unknown;
}

/** Well-known `meta` keys. */
export const META_KEYS = {
  syncCursor: "syncCursor",
  deviceId: "deviceId",
} as const;

export type CollectionTables = { [K in CollectionName]: Table<Collections[K], string> };

export type CredoDB = Dexie &
  CollectionTables & {
    dirty: Table<DirtyRow, [CollectionName, string]>;
    meta: Table<MetaRow, string>;
  };

const BASE = "id, updatedAt, deletedAt";

/** Secondary indexes per collection (the first entry is always the primary key). */
export const SCHEMA: Record<CollectionName, string> = {
  profile: BASE,
  preferences: BASE,
  gymProfiles: BASE,
  programs: `${BASE}, source`,
  programState: BASE,
  workouts: `${BASE}, startedAt, status, [status+startedAt]`,
  customExercises: BASE,
  /** `id` is the exercise id. */
  exerciseSettings: BASE,
  cardioSessions: `${BASE}, startedAt`,
  mobilitySessions: `${BASE}, startedAt, workoutId`,
  benchmarkResults: `${BASE}, benchmarkId, testedAt`,
  proteinEntries: `${BASE}, day, loggedAt`,
  proteinPresets: BASE,
  bodyMetrics: `${BASE}, day, [kind+day]`,
  coachMessages: `${BASE}, threadId, [threadId+createdAt]`,
};

export const DB_NAME = "credo";

function createDb(): CredoDB {
  const db = new Dexie(DB_NAME) as CredoDB;
  db.version(1).stores({
    ...SCHEMA,
    dirty: "[collection+id], collection",
    meta: "key",
  });
  return db;
}

let instance: CredoDB | null = null;

/** True where IndexedDB exists (the browser, or tests with fake-indexeddb). */
export function canUseDb(): boolean {
  return typeof indexedDB !== "undefined";
}

/** The shared database instance. Throws during server rendering. */
export function getDb(): CredoDB {
  if (!canUseDb()) {
    throw new Error("The local database is only available in the browser.");
  }
  instance ??= createDb();
  return instance;
}

/** Typed table accessor. */
export function table<C extends CollectionName>(collection: C): Table<Collections[C], string> {
  return getDb()[collection] as unknown as Table<Collections[C], string>;
}

/** Every collection table plus `dirty`, for transactions that touch all data. */
export function allDataTables(): Table[] {
  const db = getDb();
  return [...COLLECTION_NAMES.map((name) => db[name] as unknown as Table), db.dirty];
}

/** Close and forget the instance (tests use this between cases). */
export async function resetDbForTests(): Promise<void> {
  if (instance) {
    instance.close();
    instance = null;
  }
  await Dexie.delete(DB_NAME);
}

export async function getMeta<T = unknown>(key: string): Promise<T | undefined> {
  const row = await getDb().meta.get(key);
  return row?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await getDb().meta.put({ key, value });
}

/** A stable random id for this browser profile, created on first use. */
export async function getDeviceId(): Promise<string> {
  const db = getDb();
  return db.transaction("rw", db.meta, async () => {
    const existing = await db.meta.get(META_KEYS.deviceId);
    if (typeof existing?.value === "string") return existing.value;
    const id = crypto.randomUUID();
    await db.meta.put({ key: META_KEYS.deviceId, value: id });
    return id;
  });
}
