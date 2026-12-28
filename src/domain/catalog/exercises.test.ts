import { describe, expect, it } from "vitest";
import type { CustomExercise, ExerciseDefinition } from "../types";
import {
  MUSCLE_GROUPS,
  MUSCLE_GROUP_BY_ID,
  similarExercises,
  ALL_MUSCLE_GROUPS,
  ALL_PATTERNS,
  EQUIPMENT_PRESETS,
  EXERCISES,
  EXERCISE_BY_ID,
  alternativesFor,
  getExercise,
  isAvailable,
  searchExercises,
} from "./exercises";

/** Every id from ios/Credo/Credo/Data/ExerciseLibrary.swift. */
const SWIFT_IDS = [
  "bench_press",
  "back_squat",
  "deadlift",
  "ohp",
  "barbell_row",
  "rdl",
  "incline_db_press",
  "pullup",
  "weighted_pullup",
  "lateral_raise",
  "barbell_curl",
  "tricep_pushdown",
  "leg_press",
  "leg_curl",
  "calf_raise",
  "farmer_carry",
  "front_squat",
  "bulgarian_split_squat",
  "walking_lunge",
  "cable_row",
  "face_pull",
  "hammer_curl",
  "overhead_tricep_ext",
  "pallof_press",
  "single_leg_rdl",
  "trap_bar_deadlift",
  "hanging_knee_raise",
  "incline_bench",
  "db_ohp",
  "goblet_squat",
  "kettlebell_swing",
  "turkish_getup",
  "hip_thrust",
  "dead_hang",
  "wall_sit",
  "bird_dog",
  "mcgill_curlup",
  "side_plank",
  "med_ball_slam",
];

function get(id: string): ExerciseDefinition {
  const e = getExercise(id);
  if (!e) throw new Error(`missing ${id}`);
  return e;
}

describe("exercise catalogue integrity", () => {
  it("has at least 220 exercises with unique snake_case ids", () => {
    expect(EXERCISES.length).toBeGreaterThanOrEqual(220);
    const ids = EXERCISES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z][a-z0-9_]*$/);
    expect(EXERCISE_BY_ID.size).toBe(EXERCISES.length);
  });

  it("keeps every id from the Swift library", () => {
    for (const id of SWIFT_IDS) expect(EXERCISE_BY_ID.has(id), id).toBe(true);
  });

  it("carries over Swift multipliers, cues and videos", () => {
    expect(get("bench_press").bodyweightMultiplier).toBe(0.85);
    expect(get("back_squat").bodyweightMultiplier).toBe(1.0);
    expect(get("deadlift").bodyweightMultiplier).toBe(1.2);
    expect(get("farmer_carry").bodyweightMultiplier).toBe(0.35);
    expect(get("bench_press").cues[0]).toBe("Retract shoulder blades and arch upper back");
    expect(get("deadlift").videoUrl).toBe("https://www.youtube.com/watch?v=op9kVnSso6Q");
  });

  it("gives every exercise complete, well-formed fields", () => {
    for (const e of EXERCISES) {
      const where = e.id;
      expect(e.name.length, where).toBeGreaterThan(2);
      expect(e.primaryMuscles.length, where).toBeGreaterThan(0);
      expect(e.equipment.length, where).toBeGreaterThan(0);
      expect(e.cues.length, where).toBeGreaterThanOrEqual(3);
      expect(e.cues.length, where).toBeLessThanOrEqual(4);
      expect(e.mistakes?.length ?? 0, where).toBeGreaterThanOrEqual(1);
      expect(e.mistakes?.length ?? 0, where).toBeLessThanOrEqual(3);
      expect(e.bodyweightMultiplier, where).toBeGreaterThanOrEqual(0);
      expect(e.bodyweightMultiplier, where).toBeLessThan(2);
      expect(e.incrementKg, where).toBeGreaterThanOrEqual(0);
      expect(e.defaults.sets, where).toBeGreaterThan(0);
      expect(e.defaults.repMin, where).toBeGreaterThan(0);
      expect(e.defaults.repMax, where).toBeGreaterThanOrEqual(e.defaults.repMin);
      expect(e.defaults.restS, where).toBeGreaterThan(0);
      // Muscles never repeat between primary and secondary.
      for (const m of e.secondaryMuscles) expect(e.primaryMuscles, where).not.toContain(m);
      if (e.videoUrl) expect(e.videoUrl).toMatch(/^https:\/\//);
    }
  });

  it("gives every exercise useful, unique aliases", () => {
    for (const e of EXERCISES) {
      expect(e.aliases?.length ?? 0, e.id).toBeGreaterThan(0);
      expect(new Set(e.aliases).size, e.id).toBe(e.aliases!.length);
    }
  });

  it("uses tracking modes consistently", () => {
    for (const e of EXERCISES) {
      if (e.tracking === "weight_reps") {
        expect(e.bodyweightMultiplier, e.id).toBeGreaterThan(0);
        expect(e.incrementKg, e.id).toBeGreaterThan(0);
      }
      // Distances: carries, runs and ergs, and the one jump measured in metres.
      if (e.tracking === "carry") expect(e.id === "burpee_broad_jump" || e.pattern === "carry" || e.pattern === "cardio", e.id).toBe(true);
    }
    expect(get("plank").tracking).toBe("duration");
    expect(get("dead_hang").tracking).toBe("duration");
    expect(get("pullup").tracking).toBe("bodyweight_reps");
    expect(get("farmer_carry").tracking).toBe("carry");
    expect(get("farmer_carry").perSide).toBe(true);
  });

  // Invariants that keep a whole class of catalogue error out ("Barbell Reverse Lunge · 50 lb / hand").
  describe("catalogue invariants", () => {
    const loadsPerHand = (e: ExerciseDefinition) => e.equipment.some((q) => q === "dumbbell" || q === "kettlebell" || q === "cable");
    it("marks the load per hand only for implements held one per hand or side (dumbbells, kettlebells, cable handles)", () => {
      for (const e of EXERCISES) {
        if (!e.perSide) continue;
        expect(loadsPerHand(e), `${e.id}: per-hand load needs a dumbbell, kettlebell or cable`).toBe(true);
        expect(e.equipment.some((q) => q === "barbell" || q === "trap_bar" || q === "machine"), `${e.id}: a barbell, trap bar or machine load is never per hand`).toBe(false);
        expect(e.tracking === "weight_reps" || e.tracking === "carry", `${e.id}: unloaded work has no load per hand`).toBe(true);
      }
      expect(get("barbell_lunge").perSide).toBe(false);
      expect(get("landmine_press").perSide).toBe(false);
      expect(get("overhead_tricep_ext").perSide).toBe(false);
      expect(get("db_squeeze_press").perSide).toBe(true);
    });

    it("tags single-leg and single-arm work as unilateral (it is done, and timed, per side)", () => {
      const oneSide = /single_(leg|arm)|split_squat|lunge|step_up|pistol|archer|meadows|concentration|cossack|skater|b_stance/;
      for (const e of EXERCISES) if (oneSide.test(e.id)) expect(e.tags ?? [], e.id).toContain("unilateral");
      for (const id of ["side_plank", "bird_dog", "dead_bug", "cable_lateral_raise", "barbell_lunge"]) expect(get(id).tags ?? [], id).toContain("unilateral");
    });

    it("gives every exercise a pattern, a lead muscle and cues, and keeps patterns honest", () => {
      for (const e of EXERCISES) {
        expect(ALL_PATTERNS, e.id).toContain(e.pattern);
        expect(ALL_MUSCLE_GROUPS, e.id).toContain(e.primaryMuscles[0]);
        expect(e.cues.length, e.id).toBeGreaterThan(0);
        if (e.pattern === "isolation") expect(e.compound, `${e.id}: isolation work is not a compound`).toBe(false);
        if (e.pattern === "power") expect(e.tags ?? [], `${e.id}: a power pattern is tagged power`).toContain("power");
        if (e.pattern === "lunge") expect(e.primaryMuscles.some((m) => m === "quads" || m === "glutes"), e.id).toBe(true);
      }
      // Not lunges or hinges: a band walk and a hip airplane are drills.
      expect(get("monster_walk").pattern).toBe("isolation");
      expect(get("hip_airplane").pattern).toBe("core");
    });

    it("loads in sensible steps for the implement", () => {
      for (const e of EXERCISES) {
        if (e.tracking !== "weight_reps") continue;
        const inc = e.incrementKg;
        if (e.equipment.includes("barbell") || e.equipment.includes("trap_bar")) expect(inc, e.id).toBeGreaterThanOrEqual(1.25);
        if (e.equipment.includes("barbell") || e.equipment.includes("trap_bar")) expect(inc, e.id).toBeLessThanOrEqual(5);
        else if (e.equipment.includes("dumbbell")) expect(inc, e.id).toBeLessThanOrEqual(2.5);
        else if (e.equipment.includes("kettlebell")) expect(inc, e.id).toBeLessThanOrEqual(4);
        else if (e.equipment.includes("machine") || e.equipment.includes("cable")) expect(inc, e.id).toBeLessThanOrEqual(5);
        // A weighted lift needs something to load.
        expect(e.equipment.some((q) => q !== "bodyweight" && q !== "bench" && q !== "pull_up_bar" && q !== "rack"), `${e.id}: weight × reps with nothing to load`).toBe(true);
      }
      // Belt and plate work moves in plate steps, not machine-stack steps.
      expect(get("dip").incrementKg).toBe(2.5);
      expect(get("back_extension").incrementKg).toBe(2.5);
    });

    it("keeps the advanced variants advanced (Nordic curls, pistols, archer push-ups)", () => {
      for (const id of ["nordic_curl", "pistol_squat", "archer_push_up", "hanging_leg_raise"]) expect(get(id).difficulty, id).toBe("advanced");
      // A weighted pull-up is the next step for anyone at the top of the pull-up range, not an advanced skill.
      expect(get("weighted_pullup").difficulty).toBe("intermediate");
    });
  });

  it("tags the longevity staples", () => {
    for (const id of ["bird_dog", "mcgill_curlup", "side_plank"]) {
      expect(get(id).tags).toContain("mcgill");
    }
    for (const id of ["bench_press", "back_squat", "deadlift", "ohp", "front_squat", "trap_bar_deadlift", "incline_bench"]) {
      expect(get(id).staple, id).toBe(true);
    }
    expect(EXERCISES.filter((e) => e.tags?.includes("power")).length).toBeGreaterThanOrEqual(8);
    expect(EXERCISES.filter((e) => e.tags?.includes("unilateral")).length).toBeGreaterThanOrEqual(10);
  });

  for (const [preset, equipment] of Object.entries(EQUIPMENT_PRESETS)) {
    it(`covers every muscle group and pattern with ${preset}`, () => {
      const available = EXERCISES.filter((e) => isAvailable(e, equipment));
      for (const m of ALL_MUSCLE_GROUPS) {
        expect(
          available.some((e) => e.primaryMuscles.includes(m)),
          `${preset} has no exercise for ${m}`,
        ).toBe(true);
      }
      for (const p of ALL_PATTERNS) {
        expect(
          available.some((e) => e.pattern === p),
          `${preset} has no ${p} exercise`,
        ).toBe(true);
      }
    });
  }
});

describe("lookups", () => {
  const custom: CustomExercise = {
    id: "c1",
    createdAt: 0,
    updatedAt: 0,
    definition: { ...get("push_up"), id: "4f2c-custom", name: "Ring Push-up" },
  };

  it("finds built-in and custom exercises", () => {
    expect(getExercise("bench_press")?.name).toBe("Bench Press");
    expect(getExercise("nope")).toBeUndefined();
    expect(getExercise("4f2c-custom", [custom])?.name).toBe("Ring Push-up");
    expect(getExercise("4f2c-custom", [{ ...custom, deletedAt: 5 }])).toBeUndefined();
  });

  it("treats bodyweight as always available", () => {
    expect(isAvailable(get("push_up"), [])).toBe(true);
    expect(isAvailable(get("bench_press"), ["barbell", "bench"])).toBe(false);
    expect(isAvailable(get("bench_press"), ["barbell", "bench", "rack"])).toBe(true);
  });
});

describe("searchExercises", () => {
  it("matches names and aliases, ranking prefixes first", () => {
    const r = searchExercises({ query: "bench" });
    expect(r[0]?.id).toBe("bench_press");
    expect(r.map((e) => e.id)).toContain("db_bench_press");
    expect(searchExercises({ query: "hex bar" }).map((e) => e.id)).toContain("trap_bar_deadlift");
    expect(searchExercises({ query: "RDL" }).map((e) => e.id)).toContain("rdl");
  });

  it("matches common abbreviations and alternative names", () => {
    expect(searchExercises({ query: "OHP" })[0]?.id).toBe("ohp");
    expect(searchExercises({ query: "skull crusher" }).map((e) => e.id).slice(0, 2)).toContain("skull_crusher");
    expect(searchExercises({ query: "hex bar deadlift" })[0]?.id).toBe("trap_bar_deadlift");
    expect(searchExercises({ query: "TGU" })[0]?.id).toBe("turkish_getup");
    expect(searchExercises({ query: "farmers walk" }).map((e) => e.id)).toContain("farmer_carry");
  });

  it("ranks name-prefix and whole-word matches before alias-only matches", () => {
    const r = searchExercises({ query: "curl" }).map((e) => e.id);
    // "Curtsy Lunge" never matches "curl"; every name containing the word ranks above alias hits.
    const firstAliasOnly = r.findIndex((id) => !getExercise(id)!.name.toLowerCase().includes("curl"));
    const lastNameHit = r.map((id) => getExercise(id)!.name.toLowerCase().includes("curl")).lastIndexOf(true);
    expect(firstAliasOnly === -1 || firstAliasOnly > lastNameHit).toBe(true);
  });

  it("filters by muscle, pattern, equipment and difficulty", () => {
    const r = searchExercises({ muscle: "hamstrings", equipment: EQUIPMENT_PRESETS.bodyweight_only });
    expect(r.length).toBeGreaterThan(0);
    for (const e of r) {
      expect(e.primaryMuscles).toContain("hamstrings");
      expect(isAvailable(e, ["bodyweight"])).toBe(true);
    }
    expect(searchExercises({ pattern: "carry" }).every((e) => e.pattern === "carry")).toBe(true);
    expect(searchExercises({ uses: "kettlebell" }).every((e) => e.equipment.includes("kettlebell"))).toBe(true);
    expect(searchExercises({ maxDifficulty: "beginner" }).every((e) => e.difficulty === "beginner")).toBe(true);
    expect(searchExercises({ query: "zzzz" })).toEqual([]);
  });
});

describe("alternativesFor", () => {
  it("returns same-pattern exercises sharing a primary muscle", () => {
    const bench = get("bench_press");
    const alts = alternativesFor(bench, { equipment: EQUIPMENT_PRESETS.dumbbells_home });
    expect(alts.length).toBeGreaterThan(0);
    for (const a of alts) {
      expect(a.pattern).toBe("push");
      expect(a.primaryMuscles.some((m) => bench.primaryMuscles.includes(m))).toBe(true);
      expect(isAvailable(a, EQUIPMENT_PRESETS.dumbbells_home)).toBe(true);
      expect(a.id).not.toBe("bench_press");
    }
    expect(alts.map((a) => a.id)).toContain("db_floor_press");
  });

  it("lists favourites first and never suggests avoided exercises", () => {
    const bench = get("bench_press");
    const plain = alternativesFor(bench);
    const fav = plain[plain.length - 1]!.id;
    const ranked = alternativesFor(bench, { favorites: [fav], avoid: [plain[0]!.id] });
    expect(ranked[0]!.id).toBe(fav);
    expect(ranked.map((a) => a.id)).not.toContain(plain[0]!.id);
  });

  it("honours exclusions, difficulty and limits", () => {
    const squat = get("back_squat");
    const alts = alternativesFor(squat, { exclude: ["front_squat"], maxDifficulty: "beginner", limit: 3 });
    expect(alts.length).toBeLessThanOrEqual(3);
    expect(alts.map((a) => a.id)).not.toContain("front_squat");
    expect(alts.every((a) => a.difficulty === "beginner")).toBe(true);
    const noQuads = alternativesFor(squat, { excludeMuscles: ["quads"] });
    expect(noQuads.every((a) => !a.primaryMuscles.includes("quads"))).toBe(true);
  });
});

describe("similarExercises", () => {
  it("returns same-pattern, overlapping-muscle exercises with any equipment", () => {
    const rdl = get("rdl");
    const sim = similarExercises(rdl, 5);
    expect(sim).toHaveLength(5);
    for (const e of sim) {
      expect(e.pattern).toBe("hinge");
      expect(e.primaryMuscles.some((m) => rdl.primaryMuscles.includes(m))).toBe(true);
    }
    expect(new Set(sim.flatMap((e) => e.equipment)).size).toBeGreaterThan(1);
  });
});

describe("MUSCLE_GROUPS", () => {
  it("describes every muscle group for browsing and the body map", () => {
    expect(MUSCLE_GROUPS.map((m) => m.id).sort()).toEqual([...ALL_MUSCLE_GROUPS].sort());
    expect(MUSCLE_GROUP_BY_ID.get("glutes")).toMatchObject({ label: "Glutes", region: "legs", sides: ["back"] });
    expect(MUSCLE_GROUP_BY_ID.get("chest")!.sides).toEqual(["front"]);
    for (const m of MUSCLE_GROUPS) expect(m.sides.length).toBeGreaterThan(0);
  });
});
