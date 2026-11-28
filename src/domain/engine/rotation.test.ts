import { describe, expect, it } from "vitest";
import { getExercise, isAvailable } from "../catalog/exercises";
import type { ProgramDay } from "../types";
import { isPower } from "./roles";
import { isPinned, rotateExercises, rotationCycle, rotationFits, rotationPeriodWeeks } from "./rotation";

const day: ProgramDay = {
  id: "d1",
  label: "Upper",
  focus: ["chest", "back"],
  exercises: [
    { exerciseId: "bench_press", sets: 4, repMin: 6, repMax: 8, restS: 150 },
    { exerciseId: "cable_row", sets: 3, repMin: 10, repMax: 12, restS: 90 },
    { exerciseId: "lateral_raise", sets: 3, repMin: 12, repMax: 15, restS: 60 },
    { exerciseId: "bird_dog", sets: 2, repMin: 8, repMax: 8, restS: 20 },
  ],
};

describe("rotation cycles", () => {
  it("rotates every 3 weeks on medium, 2 on high, never on low", () => {
    expect(rotationPeriodWeeks("medium")).toBe(3);
    expect(rotationPeriodWeeks("low")).toBeNull();
    expect([1, 2, 3, 4, 6, 7].map((w) => rotationCycle(w, "medium"))).toEqual([0, 0, 0, 1, 1, 2]);
    expect([1, 2, 3, 5].map((w) => rotationCycle(w, "high"))).toEqual([0, 0, 1, 2]);
    expect(rotationCycle(10, "low")).toBe(0);
  });
});

describe("rotateExercises", () => {
  it("keeps everything in the first block", () => {
    const slots = rotateExercises(day, { week: 2, variety: "medium" });
    expect(slots.map((s) => s.exerciseId)).toEqual(day.exercises.map((e) => e.exerciseId));
    expect(slots.some((s) => s.rotated)).toBe(false);
  });

  it("rotates accessories in week 4 but never staples", () => {
    const slots = rotateExercises(day, { week: 4, variety: "medium" });
    expect(slots[0]).toMatchObject({ exerciseId: "bench_press", pinned: true, rotated: false });
    expect(slots[3]).toMatchObject({ exerciseId: "bird_dog", pinned: true });
    expect(slots[1]!.rotated).toBe(true);
    // A lateral raise has no real alternative with sensible load steps (a cable lateral jumps 2.5 kg on ~5 kg; a front raise trains the front delt): it stays.
    expect(slots[2]!).toMatchObject({ exerciseId: "lateral_raise", rotated: false });
    const row = getExercise(slots[1]!.exerciseId)!;
    expect(row.pattern).toBe("pull");
    expect(row.primaryMuscles).toContain("back");
    // No duplicates within the day.
    expect(new Set(slots.map((s) => s.exerciseId)).size).toBe(4);
  });

  it("is deterministic and honours equipment", () => {
    const opts = { week: 7, variety: "medium" as const, equipment: ["cable", "bodyweight"] as const };
    const a = rotateExercises(day, { ...opts, equipment: [...opts.equipment] });
    const b = rotateExercises(day, { ...opts, equipment: [...opts.equipment] });
    expect(a).toEqual(b);
    for (const s of a.filter((x) => x.rotated)) expect(isAvailable(getExercise(s.exerciseId)!, ["cable"])).toBe(true);
  });

  it("never rotates on low variety", () => {
    expect(rotateExercises(day, { week: 10, variety: "low" }).some((s) => s.rotated)).toBe(false);
  });

  it("pins the iOS list and catalogue staples", () => {
    expect(isPinned("incline_bench")).toBe(true);
    expect(isPinned("mcgill_curlup")).toBe(true);
    expect(isPinned("cable_row")).toBe(false);
  });
});

describe("favourites in rotation", () => {
  /** The same day with the bench press as secondary work (not the day's main lift). */
  const secondaryBench: ProgramDay = { ...day, exercises: day.exercises.map((e, i) => (i === 0 ? { ...e, role: "secondary" as const } : e)) };

  it("puts a fitting favourite into the slot in any week, even over a staple", () => {
    const slots = rotateExercises(secondaryBench, { week: 1, variety: "low", exercisePrefs: { favorites: ["db_bench_press"], avoid: [] } });
    expect(slots[0]).toMatchObject({ originalExerciseId: "bench_press", exerciseId: "db_bench_press", favorite: true, rotated: true });
  });

  it("never lets a dumbbell favourite replace a barbell main lift (review: a 30 lb goblet squat became the main lift)", () => {
    const slots = rotateExercises(day, { week: 1, variety: "low", exercisePrefs: { favorites: ["db_bench_press"], avoid: [] } });
    expect(slots[0]).toMatchObject({ exerciseId: "bench_press", rotated: false });
    const squat: ProgramDay = {
      id: "l",
      label: "Lower",
      focus: ["quads"],
      exercises: [
        { exerciseId: "back_squat", sets: 4, repMin: 6, repMax: 8, restS: 150, role: "main" },
        { exerciseId: "leg_press", sets: 3, repMin: 10, repMax: 12, restS: 90, role: "secondary" },
      ],
    };
    const s2 = rotateExercises(squat, { week: 1, variety: "low", exercisePrefs: { favorites: ["goblet_squat"], avoid: [] } });
    expect(s2.map((x) => x.exerciseId)).toEqual(["back_squat", "goblet_squat"]);
    // A favourite that loads as heavily still takes the main slot.
    const s3 = rotateExercises(squat, { week: 1, variety: "low", exercisePrefs: { favorites: ["front_squat"], avoid: [] } });
    expect(s3[0]!.exerciseId).toBe("front_squat");
  });

  it("keeps a favourite original and does not force unfitting favourites", () => {
    const slots = rotateExercises(day, { week: 4, variety: "medium", exercisePrefs: { favorites: ["cable_row", "db_curl"], avoid: [] } });
    expect(slots[1]).toMatchObject({ exerciseId: "cable_row", favorite: true, rotated: false });
    expect(slots.map((s) => s.exerciseId)).not.toContain("db_curl");
    const home = rotateExercises(day, { week: 1, variety: "low", equipment: ["dumbbell"], exercisePrefs: { favorites: ["machine_row"], avoid: [] } });
    expect(home.map((s) => s.exerciseId)).not.toContain("machine_row");
  });

  it("prefers the least recently used favourite", () => {
    const lastUsed = new Map([
      ["db_bench_press", 900],
      ["db_floor_press", 100],
    ]);
    const slots = rotateExercises(secondaryBench, {
      week: 1,
      variety: "low",
      exercisePrefs: { favorites: ["db_bench_press", "db_floor_press"], avoid: [], lastUsed },
    });
    expect(slots[0]!.exerciseId).toBe("db_floor_press");
  });

  it("never rotates in avoided exercises", () => {
    const plain = rotateExercises(day, { week: 4, variety: "medium" });
    const avoided = plain[1]!.exerciseId;
    const slots = rotateExercises(day, { week: 4, variety: "medium", exercisePrefs: { favorites: [], avoid: [avoided] } });
    expect(slots[1]!.exerciseId).not.toBe(avoided);
  });
});

describe("favourites only take slots whose role suits them", () => {
  const powerDay: ProgramDay = {
    id: "d2",
    label: "Lower",
    focus: ["quads"],
    exercises: [
      { exerciseId: "kettlebell_swing", sets: 3, repMin: 10, repMax: 10, restS: 60, role: "power" },
      { exerciseId: "back_squat", sets: 4, repMin: 6, repMax: 8, restS: 150, role: "main" },
      { exerciseId: "rdl", sets: 3, repMin: 8, repMax: 10, restS: 120, role: "secondary" },
    ],
  };
  const prefs = { favorites: ["trap_bar_deadlift"], avoid: [], lastUsed: new Map<string, number>() };

  it("never puts a heavy lift in a power slot", () => {
    for (const week of [1, 4, 7]) {
      const slots = rotateExercises(powerDay, { week, variety: "medium", exercisePrefs: prefs });
      expect(slots[0]!.exerciseId).not.toBe("trap_bar_deadlift");
      expect(isPower(getExercise(slots[0]!.exerciseId)!)).toBe(true);
    }
    // The favourite still wins the strength hinge slot.
    expect(rotateExercises(powerDay, { week: 1, variety: "medium", exercisePrefs: prefs })[2]!.exerciseId).toBe("trap_bar_deadlift");
  });

  it("infers a power slot when the plan has no roles, and never rotates a power movement into a strength slot", () => {
    const noRoles: ProgramDay = { ...powerDay, exercises: powerDay.exercises.map((e) => ({ ...e, role: undefined })) };
    expect(rotateExercises(noRoles, { week: 1, variety: "medium", exercisePrefs: prefs })[0]!.exerciseId).toBe("kettlebell_swing");
    const swingFan = { favorites: ["kettlebell_swing"], avoid: [], lastUsed: new Map<string, number>() };
    const strengthOnly: ProgramDay = { ...powerDay, exercises: powerDay.exercises.slice(1) };
    for (const week of [1, 4, 7])
      for (const s of rotateExercises(strengthOnly, { week, variety: "high", exercisePrefs: swingFan })) expect(s.exerciseId).not.toBe("kettlebell_swing");
  });
});

describe("rotationFits (a real alternative for the slot)", () => {
  const fits = (a: string, b: string) => rotationFits(getExercise(a)!, getExercise(b)!);

  it("allows sideways moves a coach would make", () => {
    expect(fits("tricep_pushdown", "overhead_tricep_ext")).toBe(true);
    expect(fits("cable_row", "chest_supported_row")).toBe(true);
    expect(fits("reverse_lunge", "walking_lunge")).toBe(true);
    expect(fits("db_curl", "hammer_curl")).toBe(true);
    expect(fits("calf_raise", "seated_calf_raise")).toBe(true);
    expect(fits("pallof_press", "cable_woodchop")).toBe(true);
  });

  it("never hands out a progression: no ladder moves, no hard rungs from outside (the review's Nordic curls and weighted pull-ups)", () => {
    expect(fits("slider_leg_curl", "nordic_curl")).toBe(false);
    expect(fits("chin_up", "weighted_pullup")).toBe(false);
    expect(fits("push_up", "decline_push_up")).toBe(false);
    expect(fits("push_up", "archer_push_up")).toBe(false);
    expect(fits("bodyweight_squat", "pistol_squat")).toBe(false);
    expect(fits("glute_bridge", "single_leg_glute_bridge")).toBe(false);
    expect(fits("chin_up", "assisted_pullup")).toBe(false);
  });

  it("keeps the job: plane, lead muscle, laterality, bench angle, core function, bridge vs deadlift", () => {
    expect(fits("lat_pulldown", "cable_row")).toBe(false);
    expect(fits("lateral_raise", "rear_delt_fly")).toBe(false);
    expect(fits("lateral_raise", "front_raise")).toBe(false);
    expect(fits("single_leg_rdl", "db_rdl")).toBe(false);
    expect(fits("db_curl", "concentration_curl")).toBe(false);
    expect(fits("incline_db_press", "db_bench_press")).toBe(false);
    expect(fits("pallof_press", "cable_crunch")).toBe(false);
    expect(fits("hip_thrust", "kb_deadlift")).toBe(false);
    expect(fits("db_bent_over_row", "renegade_row")).toBe(false);
    expect(fits("chin_up", "band_lat_pulldown")).toBe(false);
  });

  it("keeps loads and steps sensible (no one-dumbbell squat for a leg press, no 4 kg kettlebell jumps for a dumbbell press)", () => {
    expect(fits("leg_press", "goblet_squat")).toBe(false);
    expect(fits("barbell_row", "kb_gorilla_row")).toBe(false);
    expect(fits("db_ohp", "kb_press")).toBe(false);
    expect(fits("lateral_raise", "cable_lateral_raise")).toBe(false);
  });

  it("caps rotated-in exercises at the lifter's level", () => {
    const pullDay: ProgramDay = {
      id: "p",
      label: "Pull",
      focus: ["back"],
      exercises: [
        { exerciseId: "slider_leg_curl", sets: 3, repMin: 8, repMax: 12, restS: 60, role: "accessory" },
        { exerciseId: "chin_up", sets: 3, repMin: 6, repMax: 10, restS: 90, role: "secondary" },
      ],
    };
    for (const week of [4, 7, 10, 13])
      for (const s of rotateExercises(pullDay, { week, variety: "medium", maxDifficulty: "intermediate" })) expect(getExercise(s.exerciseId)!.difficulty, `${week} ${s.exerciseId}`).not.toBe("advanced");
  });
});
