import { describe, expect, it } from "vitest";
import { getExercise } from "../catalog/exercises";
import { loadingStyle, nearDuplicate, redundantGroups } from "./roles";

const ex = (id: string) => getExercise(id)!;

describe("loadingStyle", () => {
  it("tells barbells, machines, cables, free weights, bands and bodyweight apart", () => {
    expect(loadingStyle(ex("bench_press"))).toBe("barbell");
    expect(loadingStyle(ex("trap_bar_deadlift"))).toBe("barbell");
    expect(loadingStyle(ex("leg_press"))).toBe("machine");
    expect(loadingStyle(ex("cable_row"))).toBe("cable");
    expect(loadingStyle(ex("db_bench_press"))).toBe("free_weight");
    expect(loadingStyle(ex("kb_goblet_squat"))).toBe("free_weight");
    expect(loadingStyle(ex("band_row"))).toBe("band");
    expect(loadingStyle(ex("push_up"))).toBe("bodyweight");
    // Bodyweight work on a station (assisted pull-up machine) is not free bodyweight work.
    expect(loadingStyle(ex("assisted_pullup"))).toBe("machine");
  });
});

describe("nearDuplicate", () => {
  it("flags the redundant picks the review found", () => {
    expect(nearDuplicate(ex("push_up"), ex("decline_push_up"))).toBe(true);
    expect(nearDuplicate(ex("push_up"), ex("diamond_push_up"))).toBe(true);
    expect(nearDuplicate(ex("renegade_row"), ex("db_bent_over_row"))).toBe(true);
    expect(nearDuplicate(ex("db_bench_press"), ex("db_floor_press"))).toBe(true);
    expect(nearDuplicate(ex("db_curl"), ex("hammer_curl"))).toBe(true);
    // Barbell and dumbbells at the same angle are one job.
    expect(nearDuplicate(ex("bench_press"), ex("db_bench_press"))).toBe(true);
    expect(nearDuplicate(ex("ohp"), ex("db_ohp"))).toBe(true);
    expect(nearDuplicate(ex("incline_bench"), ex("incline_db_press"))).toBe(true);
    // A bodyweight split squat is a dumbbell lunge without the dumbbells.
    expect(nearDuplicate(ex("split_squat"), ex("walking_lunge"))).toBe(true);
    expect(nearDuplicate(ex("bodyweight_squat"), ex("goblet_squat"))).toBe(true);
    // Isolation work is one job whatever the implement.
    expect(nearDuplicate(ex("calf_raise"), ex("db_calf_raise"))).toBe(true);
    expect(nearDuplicate(ex("db_curl"), ex("cable_curl"))).toBe(true);
  });

  it("keeps real variations apart", () => {
    // Different loading.
    expect(nearDuplicate(ex("bench_press"), ex("incline_db_press"))).toBe(false);
    expect(nearDuplicate(ex("barbell_row"), ex("cable_row"))).toBe(false);
    // Different plane.
    expect(nearDuplicate(ex("push_up"), ex("pike_push_up"))).toBe(false);
    expect(nearDuplicate(ex("pullup"), ex("inverted_row"))).toBe(false);
    // Different lead muscle.
    expect(nearDuplicate(ex("rdl"), ex("hip_thrust"))).toBe(false);
    // Single-leg against bilateral, with load.
    expect(nearDuplicate(ex("db_rdl"), ex("single_leg_rdl"))).toBe(false);
    // Side delts against rear delts (a scapular pull).
    expect(nearDuplicate(ex("lateral_raise"), ex("rear_delt_fly"))).toBe(false);
    // Core, carries, power and the primer are chosen by function.
    expect(nearDuplicate(ex("plank"), ex("hollow_hold"))).toBe(false);
    expect(nearDuplicate(ex("farmer_carry"), ex("suitcase_carry"))).toBe(false);
    expect(nearDuplicate(ex("jump_squat"), ex("box_jump"))).toBe(false);
    expect(nearDuplicate(ex("push_up"), ex("push_up"))).toBe(false);
  });

  it("is symmetric", () => {
    for (const [a, b] of [["push_up", "decline_push_up"], ["rdl", "hip_thrust"], ["db_curl", "cable_curl"]] as const) expect(nearDuplicate(ex(a), ex(b))).toBe(nearDuplicate(ex(b), ex(a)));
  });
});

describe("redundantGroups", () => {
  it("groups near-identical exercises, largest first", () => {
    const groups = redundantGroups(["push_up", "goblet_squat", "decline_push_up", "db_curl", "diamond_push_up", "hammer_curl"].map(ex));
    expect(groups.map((g) => g.map((d) => d.id).sort())).toEqual([["decline_push_up", "diamond_push_up", "push_up"], ["db_curl", "hammer_curl"]]);
  });

  it("returns nothing for a session of real variations", () => {
    expect(redundantGroups(["back_squat", "bench_press", "barbell_row", "rdl", "lateral_raise", "db_curl"].map(ex))).toEqual([]);
  });

  it("takes a custom comparator", () => {
    expect(redundantGroups(["push_up", "decline_push_up"].map(ex), () => false)).toEqual([]);
  });
});
