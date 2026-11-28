import { describe, expect, it } from "vitest";
import { DRILL_BY_ID, MOVEMENT_PATTERNS } from "../catalog/mobility";
import type { MovementPattern } from "../types";
import {
  DEFAULT_WARMUP_MINUTES,
  generateWarmup,
  patternsToRegions,
  routineDurationS,
} from "./warmup";

const BIG_3 = ["mcgill_curlup", "side_plank", "bird_dog"];
const ids = (r: ReturnType<typeof generateWarmup>) => r.items.map((i) => i.drillId);

describe("patternsToRegions", () => {
  it("maps patterns to unique regions in canonical order", () => {
    expect(patternsToRegions(["push"])).toEqual(["chest", "shoulders", "arms"]);
    expect(patternsToRegions(["squat", "hinge"])).toEqual(["legs", "back", "core"]);
    expect(patternsToRegions(["pull", "push", "pull"])).toEqual([
      "back",
      "chest",
      "shoulders",
      "arms",
    ]);
    expect(patternsToRegions([])).toEqual([]);
  });

  it("maps every pattern to at least one region", () => {
    for (const pattern of MOVEMENT_PATTERNS)
      expect(patternsToRegions([pattern]).length, pattern).toBeGreaterThan(0);
  });
});

describe("generateWarmup", () => {
  const lower = {
    patterns: ["squat", "hinge"] as MovementPattern[],
    regions: patternsToRegions(["squat", "hinge"]),
  };
  const upper = {
    patterns: ["push", "pull"] as MovementPattern[],
    regions: patternsToRegions(["push", "pull"]),
  };

  it("opens with a raise, then the McGill Big 3", () => {
    const warmup = generateWarmup(lower);
    expect(warmup.kind).toBe("warmup");
    expect(ids(warmup)[0]).toBe("jumping_jacks");
    expect(ids(warmup).slice(1, 4)).toEqual(BIG_3);
  });

  it("adds a breathing reset ahead of the raise when there is time", () => {
    const warmup = generateWarmup({ ...lower, minutes: 10 });
    expect(ids(warmup).slice(0, 2)).toEqual(["supine_90_90_breathing", "jumping_jacks"]);
  });

  it("is deterministic and ignores input order and duplicates", () => {
    const a = generateWarmup({ patterns: ["squat", "push"], regions: ["legs"] });
    const b = generateWarmup({ patterns: ["push", "squat", "push"], regions: ["legs"] });
    expect(a).toEqual(b);
    expect(generateWarmup(lower)).toEqual(generateWarmup(lower));
  });

  it("defaults to a 6-minute budget", () => {
    expect(DEFAULT_WARMUP_MINUTES).toBe(6);
    expect(generateWarmup(lower)).toEqual(generateWarmup({ ...lower, minutes: 6 }));
  });

  it.each([3, 4, 5, 6, 8, 10, 15, 30])("fits a %i-minute budget and uses most of it", (minutes) => {
    for (const input of [
      lower,
      upper,
      { patterns: ["lunge", "carry", "power"] as MovementPattern[], regions: [] },
    ]) {
      const warmup = generateWarmup({ ...input, minutes });
      const seconds = routineDurationS(warmup);
      expect(seconds).toBeLessThanOrEqual(minutes * 60);
      if (minutes <= 10) expect(seconds).toBeGreaterThanOrEqual(minutes * 60 * 0.7);
      expect(Math.abs(warmup.estimatedMinutes - seconds / 60)).toBeLessThanOrEqual(0.5);
    }
  });

  it("clamps silly budgets", () => {
    expect(routineDurationS(generateWarmup({ ...lower, minutes: 0 }))).toBeLessThanOrEqual(180);
    expect(routineDurationS(generateWarmup({ ...lower, minutes: Number.NaN }))).toBeLessThanOrEqual(
      360,
    );
    expect(routineDurationS(generateWarmup({ ...lower, minutes: 500 }))).toBeLessThanOrEqual(1800);
  });

  it("prepares every requested pattern", () => {
    for (const pattern of MOVEMENT_PATTERNS) {
      const warmup = generateWarmup({ patterns: [pattern], regions: [] });
      const specific = warmup.items.slice(4).map((i) => DRILL_BY_ID[i.drillId]!);
      if (pattern === "core") {
        // The Big 3 already prepare the core.
        expect(ids(warmup)).toEqual(expect.arrayContaining(BIG_3));
      } else {
        expect(
          specific.some((d) => d.preparesFor.includes(pattern)),
          pattern,
        ).toBe(true);
      }
    }
  });

  it("covers each pattern of a mixed session within the default budget", () => {
    const patterns: MovementPattern[] = ["squat", "push", "pull", "carry"];
    const warmup = generateWarmup({ patterns, regions: [] });
    const specific = warmup.items.slice(4).map((i) => DRILL_BY_ID[i.drillId]!);
    for (const pattern of patterns) {
      expect(
        specific.some((d) => d.preparesFor.includes(pattern)),
        pattern,
      ).toBe(true);
    }
  });

  it("tailors drills to the session", () => {
    const lowerIds = ids(generateWarmup(lower));
    const upperIds = ids(generateWarmup(upper));
    expect(lowerIds).not.toEqual(upperIds);
    const upperSpecific = upperIds.slice(4).map((id) => DRILL_BY_ID[id]!);
    for (const drill of upperSpecific) {
      expect(
        drill.preparesFor.some((p) => p === "push" || p === "pull"),
        drill.id,
      ).toBe(true);
    }
  });

  it("uses only dynamic drills, without repeats, ordered general to specific", () => {
    const warmup = generateWarmup({
      patterns: ["squat", "lunge", "power"],
      regions: ["legs"],
      minutes: 10,
    });
    const specific = warmup.items.slice(5).map((i) => DRILL_BY_ID[i.drillId]!);
    expect(new Set(ids(warmup)).size).toBe(warmup.items.length);
    for (const drill of specific)
      expect(["mobility", "activation", "balance"]).toContain(drill.kind);
    const rank = (k: string) => (k === "mobility" ? 0 : k === "balance" ? 1 : 2);
    const ranks = specific.map((d) => rank(d.kind));
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
    // Power activation (hops, jumps) comes after everything else.
    const powerAt = specific.findIndex(
      (d) => d.kind === "activation" && d.preparesFor.includes("power"),
    );
    if (powerAt >= 0) {
      for (const drill of specific.slice(powerAt)) expect(drill.preparesFor).toContain("power");
    }
  });

  it("keeps doses brief", () => {
    const warmup = generateWarmup({ ...lower, minutes: 15 });
    for (const item of warmup.items.slice(4)) {
      if (item.reps !== undefined) expect(item.reps).toBeLessThanOrEqual(10);
      if (item.durationS !== undefined) expect(item.durationS).toBeLessThanOrEqual(30);
    }
  });

  it("falls back to a general warm-up with no input", () => {
    const warmup = generateWarmup({ patterns: [], regions: [] });
    expect(warmup.name).toBe("General warm-up");
    expect(warmup.items.length).toBeGreaterThan(4);
  });

  it("tailors to regions alone", () => {
    const warmup = generateWarmup({ patterns: [], regions: ["shoulders"] });
    expect(warmup.name).toBe("Shoulders warm-up");
    const specific = warmup.items.slice(4).map((i) => DRILL_BY_ID[i.drillId]!);
    expect(specific.length).toBeGreaterThan(0);
    for (const drill of specific) expect(drill.regions).toContain("shoulders");
  });

  it("names and describes the routine", () => {
    const warmup = generateWarmup(lower);
    expect(warmup.name).toBe("Hinge and squat warm-up");
    expect(warmup.summary).toMatch(/^Raise, McGill Big 3, then .+\.$/);
    expect(warmup.id).toBe("warmup_hinge_squat_legs_back_core_360");
  });
});
