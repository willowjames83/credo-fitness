# `src/data` — local data layer

IndexedDB (Dexie) is the source of truth for the UI. Records are exactly the shapes in
`src/domain/types.ts`; every write goes through the repository so it stamps `updatedAt` and
queues the record for sync. Everything here is browser-only (`"use client"` components, effects,
event handlers). Calling it during server rendering throws.

| Import | Use it for |
|---|---|
| `@/data/hooks` | React: live queries and the shared `UserData` snapshot |
| `@/data/repo` (or `@/data`) | Writes and one-off reads |
| `@/data/transfer` | Export, import, delete everything |
| `@/data/sync-support` | The sync client only |
| `@/data/db` | Raw Dexie access for indexed queries (`getDb()`), `meta` key/value |

## Reading in components

```tsx
"use client";
import { useUserData, useAll, useRecord, useProfile, usePreferences, useProgramState } from "@/data/hooks";

const { data, loading } = useUserData();      // UserData, soft-deleted records excluded
const workouts = useAll("workouts");          // Workout[] | undefined (undefined = loading)
const program = useRecord("programs", id);    // Program | null | undefined (null = missing/deleted)
const profile = useProfile();                 // Profile | null | undefined
const prefs = usePreferences();               // Preferences | null | undefined (null → use defaultPreferences())
const state = useProgramState();              // ProgramState | null | undefined
```

- `useUserData()` is provided once by the app shell (`UserDataProvider`) with a single set of live
  queries. Prefer it for anything derived (scores, trends, recovery): pass `data` plus an `asOf`
  to the domain functions. `loading` is true until every collection has loaded once; while
  loading `data` holds nulls and empty arrays.
- All hooks re-render on any change, from any tab. Always handle `undefined` (loading) separately
  from empty, so empty states never flash.
- For indexed queries the hooks do not cover, use `useLiveQuery` from `dexie-react-hooks` with
  `getDb()`, and filter out soft-deleted rows (`deletedAt == null`):

```tsx
const today = useLiveQuery(() =>
  getDb().proteinEntries.where("day").equals(dayKey).filter((e) => e.deletedAt == null).toArray(),
  [dayKey],
);
```

Indexes (besides `id`, `updatedAt`, `deletedAt` on every table): `programs.source`,
`workouts.startedAt|status|[status+startedAt]`, `cardioSessions.startedAt`,
`mobilitySessions.startedAt|workoutId`, `benchmarkResults.benchmarkId|testedAt`,
`proteinEntries.day|loggedAt`, `bodyMetrics.day|[kind+day]`,
`coachMessages.threadId|[threadId+createdAt]`.

## Writing

```ts
import { create, update, put, upsert, remove, get, list } from "@/data/repo";

create<C>(collection, data): Promise<Record>
// Fills id (crypto.randomUUID()), createdAt, updatedAt, deletedAt: null. You may pass `id`.
const entry = await create("proteinEntries", { day: "2026-11-27", loggedAt: Date.now(), grams: 30, label: "Shake" });

update<C>(collection, id, patch | (current) => patch): Promise<Record | undefined>
// Shallow merge. undefined if missing or soft-deleted.
await update("workouts", id, (w) => ({ exercises: [...w.exercises, next] }));

put<C>(collection, record): Promise<Record>
// Insert or replace a whole record; keeps createdAt if it exists. Use for caller-chosen ids.

upsert<C>(collection, id, patch, defaults): Promise<Record>
// Patch if it exists, else create from defaults + patch with that id (also revives a soft-deleted one).
await upsert("exerciseSettings", "bench_press", { favorite: true }, { favorite: false, avoid: false, note: null });

remove(collection, id): Promise<void>    // soft delete (sets deletedAt + updatedAt); syncs as a delete
get(collection, id, { includeDeleted? }): Promise<Record | undefined>
list(collection, { includeDeleted? }): Promise<Record[]>
```

Every mutation stamps `updatedAt` from a monotonic clock (`now()`) and marks the row dirty.
Never write to Dexie tables directly from feature code: you would skip both.

### Singletons (`id = "me"`)

```ts
import {
  getProfile, saveProfile, updateProfile,               // saveProfile(full data) creates/replaces
  getPreferences, getPreferencesOrDefault, updatePreferences, defaultPreferences,
  getProgramState, updateProgramState, defaultProgramState,
} from "@/data/repo";

await updatePreferences({ daysPerWeek: 4 });     // creates from defaultPreferences() if missing
await updateProgramState({ activeProgramId: p.id, startedAt: Date.now(), week: 1, nextDayIndex: 0 });
await saveProfile({ ...onboardingAnswers, onboardedAt: Date.now() });  // ends the onboarding gate
```

`updateProfile` returns `undefined` when no profile exists yet; onboarding uses `saveProfile`.

## Export, import, delete

```ts
import { exportAll, exportAllAsJson, importAll, wipeAll, ImportError } from "@/data/transfer";

const envelope = await exportAll();          // { format: "credo-export", version: 1, exportedAt, collections }
const json = await exportAllAsJson();        // pretty JSON string for a download
const result = await importAll(file, "merge" | "replace");   // File | Blob | JSON string | object
// → { mode, written: { workouts: 12, … }, total }. Throws ImportError (nothing written) if invalid.
await wipeAll();                             // all records, the dirty queue and meta
```

`merge` keeps local data and takes an imported record only when it is newer (`updatedAt`);
`replace` wipes first. Imported records are marked dirty so they sync. Exports exclude
soft-deleted records unless `exportAll({ includeDeleted: true })`.

## Sync support (sync client only)

```ts
import { getDirty, countDirty, markClean, applyRemote, hasAnyData } from "@/data/sync-support";

const batch = await getDirty();      // { workouts?: Workout[], … } — changed records incl. soft deletes
await markClean("workouts", ids, updatedAtById);   // clears only rows unchanged since the push
await applyRemote("workouts", records);            // last-write-wins on updatedAt; never marks dirty
await hasAnyData();                                // any record at all (guest data adoption)
```

The dirty queue is its own table (`dirty`, key `[collection+id]`), so records stay the pure
`types.ts` shape. `meta` holds `syncCursor` and `deviceId` (`getMeta`, `setMeta`, `getDeviceId`
from `@/data/db`).

## Demo data (development only)

`buildDemoData(now, weeks = 8)` / `seedDemoData(now)` in `dev-seed.ts` (used by `/app/dev/seed`,
screenshots and the e2e `seed()` fixture): an lb lifter, eight weeks ending now. The strength
history is the engine's simulator (`runSimulation` in `src/domain/engine/simulate.ts`) following
the plan: every session built with `buildWorkout` in lb (whole plates), performed honestly (the
target reps when able, the reserve left, ~0.8% strength per trained week), and the week-7 deload
the engine schedules. Records are only the real ones. Deterministic for a given `now`. Cardio,
mobility, protein, body weight and benchmarks are scripted around it. Never imported by product code.

## Tests

`src/data/data.test.ts` (`// @vitest-environment happy-dom`; `fake-indexeddb` is loaded by
`vitest.setup.ts`). Call `resetDbForTests()` from `@/data/db` in `beforeEach` for a clean database.
