import {
  SINGLETON_ID,
  type CollectionName,
  type Collections,
  type Preferences,
  type Profile,
  type ProgramState,
  type SyncMeta,
} from "@/domain/types";
import { getDb, table } from "./db";

/**
 * Typed repositories over every collection. All writes go through here so that each mutation
 * stamps `updatedAt` and marks the record dirty for sync, atomically.
 */

export type RecordOf<C extends CollectionName> = Collections[C];
type MetaKey = keyof SyncMeta;

/** Input for `create`: the record without sync metadata (id and createdAt may be supplied). */
export type NewRecord<C extends CollectionName> = Omit<RecordOf<C>, MetaKey> &
  Partial<Pick<SyncMeta, "id" | "createdAt">>;

/** Fields `update` may change. Sync metadata is managed by the repository. */
export type RecordPatch<C extends CollectionName> = Partial<Omit<RecordOf<C>, MetaKey>>;

/** Data fields of a record (no sync metadata). */
export type RecordData<C extends CollectionName> = Omit<RecordOf<C>, MetaKey>;

export interface ReadOptions {
  /** Include soft-deleted records. Default false. */
  includeDeleted?: boolean;
}

let lastStamp = 0;
/** Monotonic epoch-ms clock, so two writes in the same millisecond still order correctly. */
export function now(): number {
  const t = Date.now();
  lastStamp = t > lastStamp ? t : lastStamp + 1;
  return lastStamp;
}

export function newId(): string {
  return crypto.randomUUID();
}

function isLive(record: SyncMeta | undefined): boolean {
  return !!record && (record.deletedAt === null || record.deletedAt === undefined);
}

async function write<C extends CollectionName>(
  collection: C,
  record: RecordOf<C>,
): Promise<RecordOf<C>> {
  const db = getDb();
  const t = table(collection);
  await db.transaction("rw", t, db.dirty, async () => {
    await t.put(record);
    await db.dirty.put({ collection, id: record.id, updatedAt: record.updatedAt });
  });
  return record;
}

/** Insert a new record. Fills `id` (UUID), `createdAt`, `updatedAt` and `deletedAt: null`. */
export async function create<C extends CollectionName>(
  collection: C,
  data: NewRecord<C>,
): Promise<RecordOf<C>> {
  const t = now();
  const record = {
    ...data,
    id: data.id ?? newId(),
    createdAt: data.createdAt ?? t,
    updatedAt: t,
    deletedAt: null,
  } as unknown as RecordOf<C>;
  return write(collection, record);
}

/**
 * Shallow-merge `patch` into an existing record. Accepts a function to derive the patch from the
 * current record. Returns the updated record, or `undefined` if it does not exist or is deleted.
 */
export async function update<C extends CollectionName>(
  collection: C,
  id: string,
  patch: RecordPatch<C> | ((current: RecordOf<C>) => RecordPatch<C>),
): Promise<RecordOf<C> | undefined> {
  const db = getDb();
  const t = table(collection);
  return db.transaction("rw", t, db.dirty, async () => {
    const current = await t.get(id);
    if (!current || !isLive(current)) return undefined;
    const changes = typeof patch === "function" ? patch(current) : patch;
    const next = {
      ...current,
      ...changes,
      id: current.id,
      createdAt: current.createdAt,
      updatedAt: now(),
    } as RecordOf<C>;
    await t.put(next);
    await db.dirty.put({ collection, id, updatedAt: next.updatedAt });
    return next;
  });
}

/**
 * Insert or replace a whole record. Keeps `createdAt` if the record already exists (or uses the
 * given one), always stamps a fresh `updatedAt`.
 */
export async function put<C extends CollectionName>(
  collection: C,
  record: RecordData<C> & Partial<SyncMeta>,
): Promise<RecordOf<C>> {
  const db = getDb();
  const t = table(collection);
  return db.transaction("rw", t, db.dirty, async () => {
    const id = record.id ?? newId();
    const existing = await t.get(id);
    const stamp = now();
    const next = {
      ...record,
      id,
      createdAt: existing?.createdAt ?? record.createdAt ?? stamp,
      updatedAt: stamp,
      deletedAt: record.deletedAt ?? null,
    } as unknown as RecordOf<C>;
    await t.put(next);
    await db.dirty.put({ collection, id, updatedAt: stamp });
    return next;
  });
}

/**
 * Patch the record with a caller-chosen `id`, creating it from `defaults` + `patch` when it does
 * not exist (or was soft-deleted). For records keyed by something meaningful, e.g.
 * `upsert("exerciseSettings", "bench_press", { favorite: true }, { favorite: false, avoid: false })`.
 */
export async function upsert<C extends CollectionName>(
  collection: C,
  id: string,
  patch: RecordPatch<C>,
  defaults: RecordData<C>,
): Promise<RecordOf<C>> {
  const updated = await update(collection, id, patch);
  if (updated) return updated;
  return put(collection, { ...defaults, ...patch, id } as RecordData<C> & Partial<SyncMeta>);
}

/** Soft delete: sets `deletedAt` (and `updatedAt`) so the deletion syncs. No-op if missing. */
export async function remove<C extends CollectionName>(collection: C, id: string): Promise<void> {
  const db = getDb();
  const t = table(collection);
  await db.transaction("rw", t, db.dirty, async () => {
    const current = await t.get(id);
    if (!current || !isLive(current)) return;
    const stamp = now();
    await t.put({ ...current, deletedAt: stamp, updatedAt: stamp });
    await db.dirty.put({ collection, id, updatedAt: stamp });
  });
}

/** One record by id. Soft-deleted records read as `undefined` unless `includeDeleted`. */
export async function get<C extends CollectionName>(
  collection: C,
  id: string,
  options: ReadOptions = {},
): Promise<RecordOf<C> | undefined> {
  const record = await table(collection).get(id);
  if (!record) return undefined;
  return options.includeDeleted || isLive(record) ? record : undefined;
}

/** Every record in a collection (soft-deleted ones excluded unless `includeDeleted`). */
export async function list<C extends CollectionName>(
  collection: C,
  options: ReadOptions = {},
): Promise<RecordOf<C>[]> {
  const all = await table(collection).toArray();
  return options.includeDeleted ? all : all.filter(isLive);
}

// ───────────────────────────── singletons ─────────────────────────────

export type ProfileData = RecordData<"profile">;
export type PreferencesData = RecordData<"preferences">;
export type ProgramStateData = RecordData<"programState">;

/** Sensible defaults for a new user. Onboarding overwrites the training fields. */
export function defaultPreferences(): PreferencesData {
  return {
    daysPerWeek: 3,
    sessionMinutes: 60,
    enableSupersets: false,
    variety: "medium",
    focusMuscles: [],
    excludeMuscles: [],
    activeGymProfileId: null,
    defaultRestS: null,
    autoStartRestTimer: true,
    zone2TargetMinPerWeek: 150,
    maxHrOverride: null,
    proteinTargetG: null,
    warmupBeforeWorkout: true,
  };
}

export function defaultProgramState(): ProgramStateData {
  return { activeProgramId: null, startedAt: null, week: 1, nextDayIndex: 0 };
}

export function getProfile(): Promise<Profile | undefined> {
  return get("profile", SINGLETON_ID);
}

/** Create or fully replace the profile. */
export function saveProfile(data: ProfileData): Promise<Profile> {
  return put("profile", { ...data, id: SINGLETON_ID });
}

/** Patch the profile. Returns `undefined` when no profile exists yet (use `saveProfile`). */
export function updateProfile(patch: RecordPatch<"profile">): Promise<Profile | undefined> {
  return update("profile", SINGLETON_ID, patch);
}

export function getPreferences(): Promise<Preferences | undefined> {
  return get("preferences", SINGLETON_ID);
}

/** Stored preferences, or the defaults when none are stored (nothing is written). */
export async function getPreferencesOrDefault(): Promise<Preferences | PreferencesData> {
  return (await getPreferences()) ?? defaultPreferences();
}

/** Patch preferences, creating them from `defaultPreferences()` first if needed. */
export async function updatePreferences(patch: RecordPatch<"preferences">): Promise<Preferences> {
  const updated = await update("preferences", SINGLETON_ID, patch);
  if (updated) return updated;
  return put("preferences", { ...defaultPreferences(), ...patch, id: SINGLETON_ID });
}

export function getProgramState(): Promise<ProgramState | undefined> {
  return get("programState", SINGLETON_ID);
}

/** Patch the program state, creating it from `defaultProgramState()` first if needed. */
export async function updateProgramState(
  patch: RecordPatch<"programState">,
): Promise<ProgramState> {
  const updated = await update("programState", SINGLETON_ID, patch);
  if (updated) return updated;
  return put("programState", { ...defaultProgramState(), ...patch, id: SINGLETON_ID });
}
