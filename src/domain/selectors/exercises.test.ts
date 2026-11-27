import { describe, expect, it } from "vitest";
import { at, emptyData, setting, workout } from "../testing/fixtures";
import {
  avoidedIds,
  exerciseNote,
  exercisePreferences,
  exerciseUsage,
  favoriteIds,
  isAvoided,
  isFavorite,
  sortByMostUsed,
  sortByRecentlyUsed,
} from "./exercises";

describe("exercise settings", () => {
  const data = emptyData({
    exerciseSettings: [
      setting("bench_press", { favorite: true, note: "narrow grip" }),
      setting("dip", { avoid: true }),
      setting("rdl", { favorite: true, deletedAt: 5 }),
      setting("ohp", { favorite: true, avoid: true }),
    ],
  });

  it("lists favourites and avoided exercises", () => {
    expect(favoriteIds(data)).toEqual(["bench_press"]);
    expect(avoidedIds(data).sort()).toEqual(["dip", "ohp"]);
    expect(isFavorite(data, "bench_press")).toBe(true);
    expect(isFavorite(data, "rdl")).toBe(false);
    expect(isAvoided(data, "dip")).toBe(true);
    expect(exerciseNote(data, "bench_press")).toBe("narrow grip");
    expect(exerciseNote(data, "dip")).toBeNull();
  });
});

describe("exerciseUsage", () => {
  const w1 = workout(at(2026, 1, 5), [{ id: "bench_press", sets: [[80, 5]] }, { id: "rdl", sets: [[80, 8]] }]);
  const w2 = workout(at(2026, 1, 8), [{ id: "bench_press", sets: [[80, 5]] }, { id: "bench_press", sets: [[70, 8]] }]);
  const w3 = workout(at(2026, 1, 9), [{ id: "plank", sets: [{ durationS: 60 }] }]);

  it("counts sessions and the last use", () => {
    const u = exerciseUsage([w1, w2, w3]);
    expect(u.get("bench_press")).toEqual({ sessions: 2, lastUsedAt: w2.startedAt });
    expect(u.get("rdl")!.sessions).toBe(1);
    expect(u.has("squat")).toBe(false);
    expect(exerciseUsage([w1, w2, w3], at(2026, 1, 6)).get("bench_press")!.sessions).toBe(1);
  });

  it("sorts by most and most recently used", () => {
    const u = exerciseUsage([w1, w2, w3]);
    expect(sortByMostUsed(["rdl", "plank", "bench_press", "x"], u)).toEqual(["bench_press", "plank", "rdl", "x"]);
    expect(sortByRecentlyUsed(["x", "rdl", "bench_press", "plank"], u)).toEqual(["plank", "bench_press", "rdl", "x"]);
  });

  it("bundles preferences for the engine", () => {
    const p = exercisePreferences(emptyData({ workouts: [w1], exerciseSettings: [setting("rdl", { favorite: true })] }));
    expect(p.favorites).toEqual(["rdl"]);
    expect(p.lastUsed!.get("rdl")).toBe(w1.startedAt);
  });
});
