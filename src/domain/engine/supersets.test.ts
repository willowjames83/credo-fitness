import { describe, expect, it } from "vitest";
import { getExercise } from "../catalog/exercises";
import type { ProgramExercise } from "../types";
import { applySupersetStyle, compatiblePartners, pairScore, supersetStyleOf } from "./supersets";

const pe = (exerciseId: string, sets: number, role: ProgramExercise["role"]): ProgramExercise => ({ exerciseId, sets, repMin: 8, repMax: 12, restS: 90, role });
const ex = (id: string) => getExercise(id)!;

describe("superset style", () => {
  it("supersetStyle wins, enableSupersets maps to some/none", () => {
    expect(supersetStyleOf({ enableSupersets: true })).toBe("some");
    expect(supersetStyleOf({ enableSupersets: false })).toBe("none");
    expect(supersetStyleOf({ enableSupersets: false, supersetStyle: "mostly" })).toBe("mostly");
  });
});

describe("pairing rules", () => {
  it("never pairs shared primaries, two spine-loaded lifts or two grip-limited lifts", () => {
    expect(compatiblePartners(ex("bench_press"), ex("db_bench_press"))).toBe(false);
    expect(compatiblePartners(ex("back_squat"), ex("rdl"))).toBe(false);
    expect(compatiblePartners(ex("deadlift"), ex("pullup"))).toBe(false);
    expect(compatiblePartners(ex("barbell_row"), ex("farmer_carry"))).toBe(false);
    expect(compatiblePartners(ex("bench_press"), ex("chest_supported_row"))).toBe(true);
  });

  it("prefers antagonists and one-station pairs", () => {
    expect(pairScore(ex("bench_press"), ex("chest_supported_row"))).toBeGreaterThan(pairScore(ex("bench_press"), ex("leg_curl")));
    expect(pairScore(ex("ohp"), ex("lat_pulldown"))).toBeGreaterThan(pairScore(ex("ohp"), ex("cable_row")));
    expect(pairScore(ex("db_curl"), ex("tricep_pushdown"))).toBeGreaterThan(pairScore(ex("db_curl"), ex("lateral_raise")));
  });
});

describe("mostly supersets", () => {
  const day = (): ProgramExercise[] => [
    pe("bird_dog", 2, "primer"),
    pe("back_squat", 4, "main"),
    pe("bench_press", 4, "main"),
    pe("chest_supported_row", 4, "secondary"),
    pe("rdl", 3, "secondary"),
    pe("lateral_raise", 3, "accessory"),
    pe("db_curl", 3, "accessory"),
    pe("tricep_pushdown", 3, "accessory"),
    pe("pallof_press", 3, "core"),
  ];

  it("pairs nearly the whole session after the primer, partners adjacent and within one set", () => {
    const out = applySupersetStyle(day(), "mostly", { emphasis: "hypertrophy" });
    expect(out[0]!.exerciseId).toBe("bird_dog");
    expect(out[0]!.supersetGroup).toBeNull();
    const paired = out.filter((e) => e.supersetGroup);
    expect(paired.length).toBeGreaterThanOrEqual(6);
    for (const g of new Set(paired.map((e) => e.supersetGroup))) {
      const idx = out.map((e, i) => (e.supersetGroup === g ? i : -1)).filter((i) => i >= 0);
      expect(idx[idx.length - 1]! - idx[0]!).toBe(idx.length - 1);
      const members = idx.map((i) => out[i]!);
      expect(Math.max(...members.map((m) => m.sets)) - Math.min(...members.map((m) => m.sets))).toBeLessThanOrEqual(1);
      for (let a = 0; a < members.length; a++) for (let b = a + 1; b < members.length; b++) expect(compatiblePartners(ex(members[a]!.exerciseId), ex(members[b]!.exerciseId))).toBe(true);
      expect(members.filter((m) => m.role === "main").length).toBeLessThanOrEqual(1);
    }
    // Bench pairs with the row (antagonists).
    const bench = out.find((e) => e.exerciseId === "bench_press")!;
    expect(out.find((e) => e.exerciseId === "chest_supported_row")!.supersetGroup).toBe(bench.supersetGroup);
    // Rest after a round with a main lift is longer.
    expect(bench.restS).toBe(90);
  });

  it("with a strength emphasis the first main lift stays straight", () => {
    const out = applySupersetStyle(day(), "mostly", { emphasis: "strength" });
    expect(out.find((e) => e.exerciseId === "back_squat")!.supersetGroup).toBeNull();
  });

  it("some: antagonist accessories only, none: straight sets", () => {
    const some = applySupersetStyle(day(), "some");
    expect(some.find((e) => e.exerciseId === "back_squat")!.supersetGroup).toBeNull();
    expect(some.find((e) => e.exerciseId === "db_curl")!.supersetGroup).toBeTruthy();
    expect(applySupersetStyle(day(), "none").every((e) => !e.supersetGroup)).toBe(true);
  });
});
