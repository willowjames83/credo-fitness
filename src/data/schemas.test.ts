import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { COLLECTION_NAMES, type CollectionName, type Collections } from "@/domain/types";
import { collectionSchemas, validateRecord } from "./schemas";
import { sampleRecords } from "./sync/test-fixtures";

// ───────────── type level: each schema's output is exactly its `types.ts` type ─────────────
// Strict equality (optional modifiers, nullability and literal unions all count). If this fails
// to compile, a schema and its type have drifted apart: update `schemas.ts`.

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type SchemaMatches = {
  [K in CollectionName]: Equal<z.output<(typeof collectionSchemas)[K]>, Collections[K]>;
};
// Fails to compile (naming the collection) if any entry is `false`.
const schemasMatchTypes: { [K in CollectionName]: true } = {} as SchemaMatches;
void schemasMatchTypes;

// ───────────── runtime ─────────────

describe("collection schemas", () => {
  it("have one schema per collection", () => {
    expect(Object.keys(collectionSchemas).sort()).toEqual([...COLLECTION_NAMES].sort());
  });

  const samples = sampleRecords();

  it.each(COLLECTION_NAMES)("round-trips a %s record unchanged", (name) => {
    const record = samples[name];
    const json = JSON.parse(JSON.stringify(record));
    const parsed = collectionSchemas[name].parse(json);
    expect(parsed).toEqual(record);
  });

  it.each(COLLECTION_NAMES)("accepts a soft-deleted %s record", (name) => {
    const record = { ...samples[name], deletedAt: samples[name].updatedAt };
    expect(collectionSchemas[name].safeParse(record).success).toBe(true);
  });

  it.each(COLLECTION_NAMES)("rejects an unknown key on %s", (name) => {
    const result = collectionSchemas[name].safeParse({ ...samples[name], extra: 1 });
    expect(result.success).toBe(false);
  });

  it.each(COLLECTION_NAMES)("rejects a %s record without updatedAt", (name) => {
    const record: Record<string, unknown> = { ...samples[name] };
    delete record.updatedAt;
    expect(collectionSchemas[name].safeParse(record).success).toBe(false);
  });

  it("requires id 'me' for singletons", () => {
    for (const name of ["profile", "preferences", "programState"] as const) {
      const result = validateRecord(name, { ...samples[name], id: "other" });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.issue.path).toEqual(["id"]);
    }
  });

  it("enforces bounds", () => {
    const bad = [
      validateRecord("proteinEntries", { ...samples.proteinEntries, grams: 5_000 }),
      validateRecord("proteinEntries", { ...samples.proteinEntries, day: "27/11/2026" }),
      validateRecord("profile", { ...samples.profile, name: "x".repeat(101) }),
      validateRecord("preferences", { ...samples.preferences, daysPerWeek: 7 }),
      validateRecord("cardioSessions", { ...samples.cardioSessions, zoneSeconds: [1, 2, 3] }),
      validateRecord("coachMessages", { ...samples.coachMessages, content: "x".repeat(100_001) }),
      validateRecord("workouts", { ...samples.workouts, exercises: Array(101).fill(samples.workouts.exercises[0]) }),
    ];
    for (const r of bad) expect(r.ok).toBe(false);
  });

  it("reports a precise path for nested errors", () => {
    const w = samples.workouts;
    const broken = {
      ...w,
      exercises: [{ ...w.exercises[0]!, sets: [{ ...w.exercises[0]!.sets[0]!, massKg: -1 }] }],
    };
    const result = validateRecord("workouts", broken, 3);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issue).toMatchObject({ collection: "workouts", id: "w-1", index: 3 });
      expect(result.issue.path).toEqual(["exercises", 0, "sets", 0, "massKg"]);
    }
  });
});
