import { describe, expect, it } from "vitest";
import { routineDurationS } from "../stability/warmup";
import {
  DRILL_BY_ID,
  DRILL_KINDS,
  MOBILITY_DRILLS,
  MOVEMENT_PATTERNS,
  MUSCLE_REGIONS,
  ROUTINES,
  ROUTINE_BY_ID,
} from "./mobility";

const REQUIRED_DRILLS = [
  "mcgill_curlup",
  "side_plank",
  "bird_dog",
  "dead_hang",
  "hip_90_90",
  "worlds_greatest_stretch",
  "cat_cow",
  "thoracic_rotation",
  "ankle_rocks",
  "glute_bridge",
  "band_pull_apart",
  "scapular_pushup",
  "single_leg_balance_eyes_open",
  "single_leg_balance_eyes_closed",
  "tandem_walk",
  "couch_stretch",
  "pigeon_stretch",
  "childs_pose",
  "box_breathing",
];

const REQUIRED_ROUTINES = [
  "mcgill_big_3",
  "morning_mobility",
  "desk_reset",
  "hip_opener",
  "shoulder_thoracic_care",
  "post_lift_cooldown",
  "balance_practice",
  "full_body_recovery",
];

describe("MOBILITY_DRILLS", () => {
  it("has at least 45 drills with unique snake_case ids and names", () => {
    expect(MOBILITY_DRILLS.length).toBeGreaterThanOrEqual(45);
    const ids = MOBILITY_DRILLS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/);
    const names = MOBILITY_DRILLS.map((d) => d.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  it("includes every required drill", () => {
    expect(REQUIRED_DRILLS.filter((id) => !DRILL_BY_ID[id])).toEqual([]);
  });

  it("has the McGill Big 3 as activation drills", () => {
    for (const id of ["mcgill_curlup", "side_plank", "bird_dog"]) {
      expect(DRILL_BY_ID[id]?.kind).toBe("activation");
      expect(DRILL_BY_ID[id]?.regions).toContain("core");
    }
  });

  it("gives every drill a name, regions, a dose and 2–4 well-formed cues", () => {
    for (const drill of MOBILITY_DRILLS) {
      expect(drill.name.trim(), drill.id).not.toBe("");
      expect(drill.name.charAt(0), drill.id).toBe(drill.name.charAt(0).toUpperCase());
      expect(DRILL_KINDS, drill.id).toContain(drill.kind);
      expect(drill.regions.length, drill.id).toBeGreaterThan(0);
      for (const region of drill.regions) expect(MUSCLE_REGIONS, drill.id).toContain(region);
      for (const pattern of drill.preparesFor)
        expect(MOVEMENT_PATTERNS, drill.id).toContain(pattern);
      // Exactly one of duration or reps, positive.
      expect((drill.durationS === undefined) !== (drill.reps === undefined), drill.id).toBe(true);
      expect(drill.durationS ?? drill.reps, drill.id).toBeGreaterThan(0);
      expect(drill.cues.length, drill.id).toBeGreaterThanOrEqual(2);
      expect(drill.cues.length, drill.id).toBeLessThanOrEqual(4);
      for (const cue of drill.cues) {
        expect(cue, drill.id).toMatch(/^[A-Z0-9]/);
        expect(cue, drill.id).toMatch(/[.!]$/);
        expect(cue.length, drill.id).toBeGreaterThan(15);
      }
    }
  });

  it("covers every kind, region and preparesFor pattern", () => {
    for (const kind of DRILL_KINDS) {
      expect(
        MOBILITY_DRILLS.some((d) => d.kind === kind),
        kind,
      ).toBe(true);
    }
    for (const region of MUSCLE_REGIONS) {
      expect(
        MOBILITY_DRILLS.some((d) => d.regions.includes(region)),
        region,
      ).toBe(true);
    }
    for (const pattern of MOVEMENT_PATTERNS) {
      expect(
        MOBILITY_DRILLS.some((d) => d.preparesFor.includes(pattern)),
        pattern,
      ).toBe(true);
    }
  });

  it("covers each pattern with at least one warm-up-suitable (non-stretch) drill", () => {
    for (const pattern of MOVEMENT_PATTERNS) {
      const dynamic = MOBILITY_DRILLS.filter(
        (d) =>
          d.preparesFor.includes(pattern) && ["mobility", "activation", "balance"].includes(d.kind),
      );
      expect(dynamic.length, pattern).toBeGreaterThan(0);
    }
  });

  it("indexes every drill by id", () => {
    expect(Object.keys(DRILL_BY_ID)).toHaveLength(MOBILITY_DRILLS.length);
  });
});

describe("ROUTINES", () => {
  it("has at least 8 routines with unique ids, including the required ones", () => {
    expect(ROUTINES.length).toBeGreaterThanOrEqual(8);
    const ids = ROUTINES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(REQUIRED_ROUTINES.filter((id) => !ROUTINE_BY_ID[id])).toEqual([]);
  });

  it("references only existing drills, with positive doses", () => {
    for (const routine of ROUTINES) {
      expect(routine.items.length, routine.id).toBeGreaterThan(0);
      expect(routine.summary.length, routine.id).toBeGreaterThan(20);
      for (const item of routine.items) {
        expect(DRILL_BY_ID[item.drillId], `${routine.id} → ${item.drillId}`).toBeDefined();
        for (const value of [item.durationS, item.reps, item.sets]) {
          if (value !== undefined) expect(value, routine.id).toBeGreaterThan(0);
        }
        if (item.sets !== undefined) expect(Number.isInteger(item.sets)).toBe(true);
      }
    }
  });

  it("states an estimate close to the time the player will actually take", () => {
    for (const routine of ROUTINES) {
      const actualMin = routineDurationS(routine) / 60;
      expect(Math.abs(actualMin - routine.estimatedMinutes), routine.id).toBeLessThanOrEqual(
        Math.max(1.5, routine.estimatedMinutes * 0.2),
      );
    }
  });

  it("matches the advertised lengths of the timed routines", () => {
    expect(ROUTINE_BY_ID.morning_mobility!.estimatedMinutes).toBe(10);
    expect(ROUTINE_BY_ID.desk_reset!.estimatedMinutes).toBe(5);
    expect(ROUTINE_BY_ID.full_body_recovery!.estimatedMinutes).toBe(20);
  });

  it("McGill Big 3 uses only the three McGill drills in a descending pyramid", () => {
    const routine = ROUTINE_BY_ID.mcgill_big_3!;
    expect(new Set(routine.items.map((i) => i.drillId))).toEqual(
      new Set(["mcgill_curlup", "side_plank", "bird_dog"]),
    );
    const curlUps = routine.items.filter((i) => i.drillId === "mcgill_curlup").map((i) => i.reps);
    expect(curlUps).toEqual([5, 3, 1]);
  });

  it("balance practice is built from balance drills", () => {
    for (const item of ROUTINE_BY_ID.balance_practice!.items) {
      expect(DRILL_BY_ID[item.drillId]?.kind).toBe("balance");
    }
  });
});
