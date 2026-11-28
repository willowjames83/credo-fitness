import { describe, expect, it } from "vitest";
import { getExercise, isAvailable } from "../catalog/exercises";
import type { ProgramDay } from "../types";
import { isPower } from "./roles";
import { isPinned, rotateExercises, rotationCycle, rotationPeriodWeeks } from "./rotation";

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
    expect(slots[2]!.rotated).toBe(true);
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
