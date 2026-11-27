// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { BodyMetric, ProteinEntry } from "@/domain/types";
import { getDb, getDeviceId, resetDbForTests } from "./db";
import {
  create,
  defaultPreferences,
  get,
  getPreferences,
  getProfile,
  list,
  put,
  remove,
  saveProfile,
  update,
  upsert,
  updatePreferences,
  updateProfile,
  updateProgramState,
} from "./repo";
import { applyRemote, countDirty, getDirty, hasAnyData, markClean } from "./sync-support";
import { exportAll, importAll, ImportError, wipeAll } from "./transfer";

function entry(overrides: Partial<ProteinEntry> = {}): Omit<ProteinEntry, "id" | "createdAt" | "updatedAt" | "deletedAt"> {
  return {
    day: "2026-11-27",
    loggedAt: 1_700_000_000_000,
    grams: 20,
    label: "Greek yoghurt",
    sourceId: null,
    ...overrides,
  };
}

const profileData = {
  name: "Sam",
  birthYear: 1985,
  sex: "female" as const,
  heightCm: 170,
  massKg: 64,
  experience: "intermediate" as const,
  goal: "longevity" as const,
  units: { mass: "kg" as const, distance: "km" as const },
  onboardedAt: null,
};

beforeEach(async () => {
  await resetDbForTests();
});
afterEach(async () => {
  await resetDbForTests();
});

describe("repo", () => {
  it("creates records with id and timestamps", async () => {
    const r = await create("proteinEntries", entry());
    expect(r.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(r.createdAt).toBe(r.updatedAt);
    expect(r.deletedAt).toBeNull();
    expect(await get("proteinEntries", r.id)).toEqual(r);
  });

  it("updates with a patch or a function and restamps updatedAt", async () => {
    const r = await create("proteinEntries", entry());
    const a = await update("proteinEntries", r.id, { grams: 30 });
    expect(a?.grams).toBe(30);
    expect(a!.updatedAt).toBeGreaterThan(r.updatedAt);
    expect(a!.createdAt).toBe(r.createdAt);
    const b = await update("proteinEntries", r.id, (cur) => ({ grams: cur.grams + 1 }));
    expect(b?.grams).toBe(31);
    expect(await update("proteinEntries", "missing", { grams: 1 })).toBeUndefined();
  });

  it("put inserts or replaces, preserving createdAt", async () => {
    const first = await put("proteinEntries", { ...entry(), id: "fixed" });
    const second = await put("proteinEntries", { ...entry({ label: "Eggs" }), id: "fixed" });
    expect(second.createdAt).toBe(first.createdAt);
    expect(second.updatedAt).toBeGreaterThan(first.updatedAt);
    expect((await get("proteinEntries", "fixed"))?.label).toBe("Eggs");
  });

  it("soft deletes: hidden from get/list, kept with includeDeleted", async () => {
    const a = await create("proteinEntries", entry());
    const b = await create("proteinEntries", entry({ label: "Eggs" }));
    await remove("proteinEntries", a.id);
    expect(await get("proteinEntries", a.id)).toBeUndefined();
    expect((await list("proteinEntries")).map((r) => r.id)).toEqual([b.id]);
    const raw = await get("proteinEntries", a.id, { includeDeleted: true });
    expect(raw?.deletedAt).toBeTypeOf("number");
    expect(raw!.updatedAt).toBe(raw!.deletedAt);
    expect(await list("proteinEntries", { includeDeleted: true })).toHaveLength(2);
    // Updating a deleted record is a no-op.
    expect(await update("proteinEntries", a.id, { grams: 99 })).toBeUndefined();
  });

  it("uses secondary indexes", async () => {
    await create("bodyMetrics", { day: "2026-11-01", kind: "weight", value: 80, source: "manual" } satisfies Omit<BodyMetric, "id" | "createdAt" | "updatedAt" | "deletedAt">);
    await create("bodyMetrics", { day: "2026-11-02", kind: "weight", value: 79.5, source: "manual" });
    await create("bodyMetrics", { day: "2026-11-02", kind: "steps", value: 9000, source: "manual" });
    const weights = await getDb()
      .bodyMetrics.where("[kind+day]")
      .between(["weight", "2026-11-01"], ["weight", "2026-11-30"])
      .toArray();
    expect(weights.map((w) => w.value)).toEqual([80, 79.5]);
  });

  it("handles singletons", async () => {
    expect(await getProfile()).toBeUndefined();
    expect(await updateProfile({ name: "X" })).toBeUndefined();
    const p = await saveProfile(profileData);
    expect(p.id).toBe("me");
    const p2 = await updateProfile({ onboardedAt: 123 });
    expect(p2?.onboardedAt).toBe(123);

    const prefs = await updatePreferences({ daysPerWeek: 4 });
    expect(prefs).toMatchObject({ ...defaultPreferences(), daysPerWeek: 4, id: "me" });
    expect((await updatePreferences({ variety: "high" })).daysPerWeek).toBe(4);
    expect((await getPreferences())?.variety).toBe("high");

    const ps = await updateProgramState({ activeProgramId: "p1" });
    expect(ps).toMatchObject({ activeProgramId: "p1", week: 1, nextDayIndex: 0 });
  });

  it("upserts records keyed by a caller-chosen id", async () => {
    const defaults = { favorite: false, avoid: false, note: null };
    const a = await upsert("exerciseSettings", "bench_press", { favorite: true }, defaults);
    expect(a).toMatchObject({ id: "bench_press", favorite: true, avoid: false });
    const b = await upsert("exerciseSettings", "bench_press", { note: "narrow grip" }, defaults);
    expect(b).toMatchObject({ favorite: true, note: "narrow grip", createdAt: a.createdAt });
    await remove("exerciseSettings", "bench_press");
    const c = await upsert("exerciseSettings", "bench_press", { avoid: true }, defaults);
    expect(c).toMatchObject({ favorite: false, avoid: true, deletedAt: null });
  });

  it("creates a stable device id", async () => {
    const a = await getDeviceId();
    expect(await getDeviceId()).toBe(a);
  });
});

describe("dirty tracking", () => {
  it("marks every mutation dirty", async () => {
    const a = await create("proteinEntries", entry());
    await saveProfile(profileData);
    expect(await countDirty()).toBe(2);
    const dirty = await getDirty();
    expect(dirty.proteinEntries?.map((r) => r.id)).toEqual([a.id]);
    expect(dirty.profile?.[0]?.name).toBe("Sam");

    await markClean("proteinEntries", [a.id], { [a.id]: a.updatedAt });
    expect(await countDirty()).toBe(1);

    await remove("proteinEntries", a.id);
    const after = await getDirty();
    expect(after.proteinEntries?.[0]?.deletedAt).toBeTypeOf("number");
  });

  it("keeps the flag when the record changed after the push", async () => {
    const a = await create("proteinEntries", entry());
    const pushedAt = a.updatedAt;
    await update("proteinEntries", a.id, { grams: 40 });
    await markClean("proteinEntries", [a.id], { [a.id]: pushedAt });
    expect(await countDirty()).toBe(1);
  });
});

describe("applyRemote", () => {
  it("is last-write-wins on updatedAt and never marks dirty", async () => {
    const local = await create("proteinEntries", entry());
    await markClean("proteinEntries", [local.id], { [local.id]: local.updatedAt });

    const older = { ...local, label: "Older", updatedAt: local.updatedAt - 10 };
    expect(await applyRemote("proteinEntries", [older])).toBe(0);
    expect((await get("proteinEntries", local.id))?.label).toBe("Greek yoghurt");

    const newer = { ...local, label: "Newer", updatedAt: local.updatedAt + 10 };
    const fresh = { ...local, id: "remote-only", label: "Remote" };
    expect(await applyRemote("proteinEntries", [newer, fresh])).toBe(2);
    expect((await get("proteinEntries", local.id))?.label).toBe("Newer");
    expect((await get("proteinEntries", "remote-only"))?.label).toBe("Remote");
    expect(await countDirty()).toBe(0);
  });

  it("drops a superseded local dirty flag and applies remote deletes", async () => {
    const local = await create("proteinEntries", entry());
    const remoteDelete = { ...local, deletedAt: local.updatedAt + 5, updatedAt: local.updatedAt + 5 };
    await applyRemote("proteinEntries", [remoteDelete]);
    expect(await get("proteinEntries", local.id)).toBeUndefined();
    expect(await countDirty()).toBe(0);
  });

  it("reports whether there is any data", async () => {
    expect(await hasAnyData()).toBe(false);
    await create("proteinEntries", entry());
    expect(await hasAnyData()).toBe(true);
  });
});

describe("export / import", () => {
  it("round-trips through JSON in replace mode", async () => {
    await saveProfile(profileData);
    const a = await create("proteinEntries", entry());
    const gone = await create("proteinEntries", entry({ label: "Deleted" }));
    await remove("proteinEntries", gone.id);

    const file = JSON.stringify(await exportAll());
    await wipeAll();
    expect(await hasAnyData()).toBe(false);

    const result = await importAll(file, "replace");
    expect(result.total).toBe(2);
    expect(await get("proteinEntries", a.id)).toEqual(a);
    expect(await get("proteinEntries", gone.id, { includeDeleted: true })).toBeUndefined();
    expect((await getProfile())?.name).toBe("Sam");
    expect(await countDirty()).toBe(2);
  });

  it("accepts a Blob", async () => {
    await create("proteinEntries", entry());
    const blob = new Blob([JSON.stringify(await exportAll())], { type: "application/json" });
    await wipeAll();
    expect((await importAll(blob, "replace")).total).toBe(1);
  });

  it("merges by updatedAt", async () => {
    const a = await create("proteinEntries", entry());
    const snapshot = await exportAll();
    await update("proteinEntries", a.id, { label: "Edited locally" });
    const b = await create("proteinEntries", entry({ label: "Local only" }));

    const result = await importAll(snapshot, "merge");
    expect(result.total).toBe(0); // the export is older than the local edit
    expect((await get("proteinEntries", a.id))?.label).toBe("Edited locally");
    expect(await get("proteinEntries", b.id)).toBeDefined();
  });

  it("rejects invalid files without writing", async () => {
    await create("proteinEntries", entry());
    await expect(importAll("not json", "replace")).rejects.toBeInstanceOf(ImportError);
    await expect(importAll({ format: "other" }, "replace")).rejects.toBeInstanceOf(ImportError);
    await expect(
      importAll(
        { format: "credo-export", version: 1, exportedAt: 1, collections: { workouts: [{ id: 5 }] } },
        "replace",
      ),
    ).rejects.toThrow(/collections\.workouts/);
    expect(await list("proteinEntries")).toHaveLength(1);
  });
});
