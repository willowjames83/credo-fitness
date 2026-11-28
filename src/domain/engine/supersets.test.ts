import { describe, expect, it } from "vitest";
import { getExercise } from "../catalog/exercises";
import type { ProgramExercise } from "../types";
import { applySupersetStyle, compatiblePartners, degradesLift, goodPair, needsBrace, pairScore, stationsCompatible, supersetStyleOf } from "./supersets";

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

  it("never lets a partner pre-fatigue the brace or grip a heavy squat or hinge needs", () => {
    // Core work is fine next to the leg press (a machine supports the trunk), not next to the deadlift.
    expect(compatiblePartners(ex("leg_press"), ex("pallof_press"))).toBe(true);
    expect(compatiblePartners(ex("deadlift"), ex("pallof_press"))).toBe(false);
    expect(compatiblePartners(ex("back_squat"), ex("dead_bug"))).toBe(false);
    expect(compatiblePartners(ex("goblet_squat"), ex("farmer_carry"))).toBe(false);
    // Grip work next to a hinge held in the hands.
    expect(compatiblePartners(ex("rdl"), ex("barbell_curl"))).toBe(false);
    expect(compatiblePartners(ex("db_rdl"), ex("hammer_curl"))).toBe(false);
    expect(compatiblePartners(ex("rdl"), ex("lat_pulldown"))).toBe(false);
    // …but a press or a raise is fine, and a hip thrust needs neither.
    expect(compatiblePartners(ex("rdl"), ex("incline_db_press"))).toBe(true);
    expect(compatiblePartners(ex("trap_bar_deadlift"), ex("lateral_raise"))).toBe(true);
    expect(compatiblePartners(ex("hip_thrust"), ex("hammer_curl"))).toBe(true);
    expect(degradesLift(ex("deadlift"), ex("pallof_press"))).toBe(true);
    expect(degradesLift(ex("pallof_press"), ex("deadlift"))).toBe(false);
  });

  it("keeps a pair at one station", () => {
    expect(stationsCompatible(ex("bench_press"), ex("barbell_row"))).toBe(false);
    expect(stationsCompatible(ex("leg_press"), ex("leg_curl"))).toBe(false);
    expect(stationsCompatible(ex("bench_press"), ex("lat_pulldown"))).toBe(false);
    expect(stationsCompatible(ex("face_pull"), ex("tricep_pushdown"))).toBe(true);
    expect(stationsCompatible(ex("bench_press"), ex("chest_supported_row"))).toBe(true);
    expect(stationsCompatible(ex("leg_press"), ex("push_up"))).toBe(true);
    expect(goodPair(ex("bench_press"), ex("barbell_row"))).toBe(false);
    expect(goodPair(ex("bench_press"), ex("chest_supported_row"))).toBe(true);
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

  it("pairs only at one station and never degrades a heavy lift", () => {
    const out = applySupersetStyle(
      [pe("deadlift", 4, "main"), pe("bench_press", 4, "main"), pe("barbell_row", 4, "secondary"), pe("pallof_press", 3, "core"), pe("barbell_curl", 3, "accessory"), pe("lateral_raise", 3, "accessory")],
      "mostly",
      { emphasis: "hypertrophy" },
    );
    const group = (id: string) => out.find((e) => e.exerciseId === id)!.supersetGroup;
    const partners = (id: string) => out.filter((e) => e.supersetGroup && e.supersetGroup === group(id) && e.exerciseId !== id).map((e) => e.exerciseId);
    expect(partners("deadlift")).not.toContain("pallof_press");
    expect(partners("deadlift")).not.toContain("barbell_curl");
    expect(partners("bench_press")).not.toContain("barbell_row");
    for (const g of new Set(out.map((e) => e.supersetGroup).filter(Boolean))) {
      const members = out.filter((e) => e.supersetGroup === g).map((e) => ex(e.exerciseId));
      for (let a = 0; a < members.length; a++) for (let b = a + 1; b < members.length; b++) expect(goodPair(members[a]!, members[b]!)).toBe(true);
    }
  });

  it("forms a compound + two isolations tri-set only when time requires it", () => {
    const day = () => [pe("db_ohp", 3, "secondary"), pe("leg_curl", 3, "accessory"), pe("db_curl", 3, "accessory")];
    const compoundTri = (list: ProgramExercise[]) => [...new Set(list.map((e) => e.supersetGroup).filter(Boolean))].some((g) => list.filter((e) => e.supersetGroup === g).length === 3);
    expect(compoundTri(applySupersetStyle(day(), "mostly"))).toBe(false);
    expect(compoundTri(applySupersetStyle(day(), "mostly", { allowCompoundTriSets: true }))).toBe(true);
    // Three small moves may always share a round.
    const small = applySupersetStyle([pe("tricep_pushdown", 3, "accessory"), pe("cable_curl", 3, "accessory"), pe("cable_crunch", 3, "core")], "mostly");
    expect(compoundTri(small)).toBe(true);
  });

  it("does not grow a partner when the caller manages set counts", () => {
    const list = () => [pe("bench_press", 4, "main"), pe("chest_supported_row", 2, "secondary")];
    expect(applySupersetStyle(list(), "mostly").find((e) => e.exerciseId === "chest_supported_row")!.sets).toBe(3);
    const kept = applySupersetStyle(list(), "mostly", { growPartners: false });
    expect(kept.find((e) => e.exerciseId === "chest_supported_row")!.sets).toBe(2);
    expect(kept.every((e) => e.supersetGroup)).toBe(true);
  });

  it("ends the day with lower-skill work", () => {
    const out = applySupersetStyle(
      [pe("back_squat", 4, "main"), pe("lateral_raise", 3, "accessory"), pe("tricep_pushdown", 3, "accessory"), pe("rdl", 3, "secondary"), pe("plank", 3, "core")],
      "mostly",
      { emphasis: "strength" },
    );
    const last = out[out.length - 1]!;
    const lastBlock = last.supersetGroup ? out.filter((e) => e.supersetGroup === last.supersetGroup) : [last];
    for (const e of lastBlock) {
      expect(e.role).not.toBe("main");
      expect(needsBrace(ex(e.exerciseId))).toBe(false);
    }
    expect(out[0]!.exerciseId).toBe("back_squat");
  });

  it("some: a carry can take a core or small finisher", () => {
    const out = applySupersetStyle([pe("goblet_squat", 3, "main"), pe("db_bench_press", 3, "main"), pe("db_row", 3, "secondary"), pe("dead_bug", 2, "core"), pe("farmer_carry", 2, "carry")], "some");
    const carry = out.find((e) => e.exerciseId === "farmer_carry")!;
    expect(carry.supersetGroup).toBeTruthy();
    expect(out.find((e) => e.exerciseId === "dead_bug")!.supersetGroup).toBe(carry.supersetGroup);
  });

  it("some: antagonist accessories only, none: straight sets", () => {
    const some = applySupersetStyle(day(), "some");
    expect(some.find((e) => e.exerciseId === "back_squat")!.supersetGroup).toBeNull();
    expect(some.find((e) => e.exerciseId === "db_curl")!.supersetGroup).toBeTruthy();
    expect(applySupersetStyle(day(), "none").every((e) => !e.supersetGroup)).toBe(true);
  });
});
