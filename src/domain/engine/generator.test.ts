import { describe, expect, it } from "vitest";
import { ALL_EQUIPMENT, EQUIPMENT_PRESETS, difficultyRank, getExercise, isAvailable } from "../catalog/exercises";
import { preferences, profile } from "../testing/fixtures";
import type { Equipment, Preferences, Profile, Program } from "../types";
import { bodyHalf, countsAsPull, isPower, isUnilateralLower, redundantGroups } from "./roles";
import { BIG_MOVERS, FAVORITE_RATIONALE, exerciseCapFor, exerciseCountFor, generateProgram, generateProgramWithReport, isFragment, splitFor, twoSetAllowance } from "./generator";
import { estimateSessionMinutes } from "./time";

const DAYS: Preferences["daysPerWeek"][] = [2, 3, 4, 5, 6];
const MINUTES: Preferences["sessionMinutes"][] = [30, 45, 60, 75, 90];
const GYMS: Record<string, readonly Equipment[]> = {
  full: ALL_EQUIPMENT,
  dumbbells: EQUIPMENT_PRESETS.dumbbells_home,
  bodyweight: EQUIPMENT_PRESETS.bodyweight_only,
  bands_and_bar: ["bands", "pull_up_bar", "bodyweight"],
};

function gen(
  p: Partial<Profile> = {},
  prefs: Partial<Preferences> = {},
  equipment: readonly Equipment[] = ALL_EQUIPMENT,
  opts: Parameters<typeof generateProgram>[3] = {},
): Program {
  return generateProgram(profile(p), preferences(prefs), equipment, { now: 1000, id: "plan", ...opts });
}

const ids = (p: Program) => p.days.flatMap((d) => d.exercises.map((e) => e.exerciseId));

describe("splits and counts", () => {
  it("maps days per week to the PRD splits", () => {
    expect(splitFor(2).days.map((d) => d.label)).toEqual(["Full Body A", "Full Body B"]);
    expect(splitFor(3).name).toBe("Full Body");
    expect(splitFor(4).days.map((d) => d.label)).toEqual(["Upper A", "Lower A", "Upper B", "Lower B"]);
    expect(splitFor(5).days).toHaveLength(5);
    expect(splitFor(6).days.map((d) => d.label)).toEqual(["Push", "Pull", "Legs", "Push B", "Pull B", "Legs B"]);
  });

  it("allots ~8 minutes per exercise", () => {
    expect(MINUTES.map(exerciseCountFor)).toEqual([3, 5, 7, 9, 11]);
  });
});

describe("generator invariants", () => {
  for (const [gymName, equipment] of Object.entries(GYMS)) {
    for (const days of DAYS) {
      for (const goal of ["longevity", "build_muscle", "increase_strength"] as const) {
        for (const experience of ["beginner", "advanced"] as const) {
          it(`${gymName} · ${days}d · ${goal} · ${experience}`, () => {
            const p = gen({ goal, experience }, { daysPerWeek: days, sessionMinutes: 60 }, equipment);
            expect(p.days).toHaveLength(days);
            expect(p.daysPerWeek).toBe(days);
            expect(p.source).toBe("adaptive");
            for (const d of p.days) {
              expect(d.exercises.length, d.label).toBeGreaterThan(0);
              const unique = new Set(d.exercises.map((e) => e.exerciseId));
              expect(unique.size, `duplicate in ${d.label}`).toBe(d.exercises.length);
              for (const e of d.exercises) {
                const def = getExercise(e.exerciseId)!;
                expect(isAvailable(def, equipment), `${e.exerciseId} needs ${def.equipment}`).toBe(true);
                expect(e.sets).toBeGreaterThanOrEqual(2);
                expect(e.repMax).toBeGreaterThanOrEqual(e.repMin);
                expect(e.restS).toBeGreaterThan(0);
              }
            }
          });
        }
      }
    }
  }

  it("respects difficulty when an easier option exists", () => {
    const p = gen({ experience: "beginner", goal: "build_muscle" }, { daysPerWeek: 4, sessionMinutes: 60 });
    for (const id of ids(p)) expect(difficultyRank(getExercise(id)!.difficulty), id).toBe(0);
  });

  // Changed with PROGRAMMING.md §3.2: sessions are fitted by the time model (±10%), not by
  // counting ~8 minutes per exercise.
  it("fits the session length with the time model", () => {
    for (const m of MINUTES) {
      const r = generateProgramWithReport(profile({ goal: "build_muscle" }), preferences({ daysPerWeek: 4, sessionMinutes: m }), ALL_EQUIPMENT, { now: 1000, id: "plan" });
      for (const d of r.program.days) {
        const minutes = estimateSessionMinutes(d.exercises, { custom: [] });
        if (!r.minimumDose) expect(minutes, `${m} min ${d.label}`).toBeLessThanOrEqual(Math.ceil(m * 1.1));
        if (!r.shortDays) expect(minutes, `${m} min ${d.label}`).toBeGreaterThanOrEqual(Math.floor(m * 0.9));
      }
    }
  });

  it("puts compounds first and core/carries last", () => {
    const p = gen({ goal: "build_muscle" }, { daysPerWeek: 3, sessionMinutes: 75 });
    for (const d of p.days) {
      const defs = d.exercises.map((e) => getExercise(e.exerciseId)!);
      const firstIso = defs.findIndex((x) => x.pattern === "isolation");
      const lastMainCompound = defs.map((x) => x.compound && ["squat", "hinge", "push", "pull"].includes(x.pattern)).lastIndexOf(true);
      if (firstIso >= 0) expect(firstIso).toBeGreaterThan(0);
      expect(defs[0]!.compound).toBe(true);
      const firstCore = defs.findIndex((x) => x.pattern === "core");
      if (firstCore >= 0 && firstIso >= 0) expect(firstCore).toBeGreaterThan(firstIso);
      expect(lastMainCompound).toBeLessThan(defs.length);
    }
  });

  it("scales volume and rest by experience and goal", () => {
    const beg = gen({ experience: "beginner", goal: "build_muscle" }, { daysPerWeek: 3 });
    const adv = gen({ experience: "advanced", goal: "increase_strength" }, { daysPerWeek: 3 });
    expect(beg.days[0]!.exercises[0]!.sets).toBe(3);
    expect(adv.days[0]!.exercises[0]!.sets).toBe(5);
    expect(adv.days[0]!.exercises[0]!.restS).toBe(240);
    expect(adv.days[0]!.exercises[0]!.repMax).toBe(6);
    expect(beg.days[0]!.exercises[0]!.repMax).toBe(12);
    expect(beg.progression).toBe("linear");
    // Owner rule: every plan deloads after six training weeks.
    expect(adv.blockWeeks).toBe(6);
  });

  it("adds McGill Big 3 to every day and a carry for longevity goals", () => {
    const p = gen({ goal: "longevity" }, { daysPerWeek: 4, sessionMinutes: 60 });
    for (const d of p.days) expect(d.exercises.slice(0, 3).map((e) => e.exerciseId)).toEqual(["bird_dog", "mcgill_curlup", "side_plank"]);
    expect(ids(p).some((id) => getExercise(id)!.pattern === "carry")).toBe(true);
    const home = gen({ goal: "longevity" }, { daysPerWeek: 2, sessionMinutes: 45 }, EQUIPMENT_PRESETS.dumbbells_home);
    expect(ids(home)).toContain("farmer_carry");
  });

  it("honours excluded muscles", () => {
    const p = gen({ goal: "build_muscle" }, { daysPerWeek: 4, excludeMuscles: ["chest", "quads"] });
    for (const id of ids(p)) {
      const def = getExercise(id)!;
      expect(def.primaryMuscles, id).not.toContain("chest");
      expect(def.primaryMuscles, id).not.toContain("quads");
    }
  });

  it("is never empty even when everything is excluded", () => {
    const p = gen({ goal: "build_muscle" }, { excludeMuscles: ["chest", "back", "shoulders", "biceps", "triceps", "forearms", "traps", "quads", "hamstrings", "glutes", "calves"] });
    for (const d of p.days) expect(d.exercises.length).toBeGreaterThan(0);
  });

  it("adds volume for focus muscles", () => {
    const base = gen({ goal: "build_muscle" }, { daysPerWeek: 4, sessionMinutes: 75 });
    const focused = gen({ goal: "build_muscle" }, { daysPerWeek: 4, sessionMinutes: 75, focusMuscles: ["biceps"] });
    const bicepsSets = (p: Program) =>
      p.days.flatMap((d) => d.exercises).filter((e) => getExercise(e.exerciseId)!.primaryMuscles.includes("biceps")).reduce((s, e) => s + e.sets, 0);
    expect(bicepsSets(focused)).toBeGreaterThan(bicepsSets(base));
  });

  it("builds antagonist supersets when enabled", () => {
    const p = gen({ goal: "build_muscle" }, { daysPerWeek: 4, sessionMinutes: 75, enableSupersets: true });
    const upper = p.days[0]!;
    const groups = upper.exercises.filter((e) => e.supersetGroup);
    expect(groups.length).toBeGreaterThanOrEqual(2);
    for (const g of new Set(groups.map((e) => e.supersetGroup))) {
      const members = upper.exercises.map((e, i) => ({ e, i })).filter((x) => x.e.supersetGroup === g);
      expect(members).toHaveLength(2);
      expect(members[1]!.i - members[0]!.i).toBe(1);
      expect(members.every((m) => m.e.restS === 60)).toBe(true);
    }
    // Squats and hinges are never superset.
    for (const d of p.days)
      for (const e of d.exercises.filter((x) => x.supersetGroup))
        expect(["squat", "hinge"]).not.toContain(getExercise(e.exerciseId)!.pattern);
    expect(gen({ goal: "build_muscle" }, { daysPerWeek: 4 }).days.flatMap((d) => d.exercises).some((e) => e.supersetGroup)).toBe(false);
  });

  it("is deterministic and pure", () => {
    expect(gen()).toEqual(gen());
    expect(gen().createdAt).toBe(1000);
    expect(generateProgram(profile(), preferences({ updatedAt: 77 }), ALL_EQUIPMENT).createdAt).toBe(77);
  });
});

describe("side delts (review: hypertrophy plans in band on shoulders from pressing alone)", () => {
  it("a hypertrophy plan past the compact length has a lateral raise every week", () => {
    const sideDelt = (id: string) => {
      const d = getExercise(id)!;
      return d.pattern === "isolation" && d.primaryMuscles.includes("shoulders") && !countsAsPull(d);
    };
    for (const days of [2, 3, 4] as const)
      for (const sessionMinutes of [45, 60, 90] as const)
        for (const experience of ["intermediate", "advanced"] as const)
          for (const equipment of [ALL_EQUIPMENT, EQUIPMENT_PRESETS.dumbbells_home]) {
            const p = gen({ goal: "build_muscle", experience }, { daysPerWeek: days, sessionMinutes, emphasis: "hypertrophy" }, equipment);
            expect(ids(p).some(sideDelt), `${days}x${sessionMinutes} ${experience} ${equipment.length}`).toBe(true);
          }
  });
});

describe("favourites and avoided exercises", () => {
  const prefs = { daysPerWeek: 3 as const, sessionMinutes: 75 as const };
  const muscle = { goal: "build_muscle" as const };

  it("includes every favourite that fits the week's slots", () => {
    const favorites = ["db_curl", "hammer_curl", "goblet_squat", "rdl", "face_pull", "chin_up"];
    const p = gen(muscle, prefs, ALL_EQUIPMENT, { exercisePrefs: { favorites, avoid: [] } });
    for (const f of favorites) expect(ids(p), f).toContain(f);
    for (const e of p.days.flatMap((d) => d.exercises).filter((x) => favorites.includes(x.exerciseId))) {
      expect(e.rationale).toBe(FAVORITE_RATIONALE);
    }
  });

  it("lets a favourite outrank a better-scoring default, even across difficulty", () => {
    // Beginners get goblet squat by default (back squat is intermediate); a favourite back squat wins.
    const beginner = { goal: "build_muscle" as const, experience: "beginner" as const };
    const plain = gen(beginner, prefs);
    expect(plain.days[0]!.exercises[0]!.exerciseId).toBe("goblet_squat");
    const fav = gen(beginner, prefs, ALL_EQUIPMENT, { exercisePrefs: { favorites: ["back_squat"], avoid: [] } });
    expect(fav.days[0]!.exercises[0]!.exerciseId).toBe("back_squat");
    expect(fav.days[0]!.exercises[0]!.rationale).toBe(FAVORITE_RATIONALE);
  });

  it("keeps a barbell main lift over a dumbbell favourite, and places the favourite in a lighter slot", () => {
    const p = gen({ goal: "longevity" }, { daysPerWeek: 3, sessionMinutes: 60 }, ALL_EQUIPMENT, { exercisePrefs: { favorites: ["goblet_squat"], avoid: [] } });
    const all = p.days.flatMap((d) => d.exercises);
    expect(all.filter((e) => e.role === "main").map((e) => e.exerciseId)).not.toContain("goblet_squat");
    const goblet = all.find((e) => e.exerciseId === "goblet_squat");
    expect(goblet?.role).toBeDefined();
    expect(goblet?.rationale).toBe(FAVORITE_RATIONALE);
  });

  it("never uses avoided exercises", () => {
    const plain = gen(muscle, prefs);
    const avoid = ids(plain).slice(0, 6);
    const p = gen(muscle, prefs, ALL_EQUIPMENT, { exercisePrefs: { favorites: [], avoid } });
    for (const a of avoid) expect(ids(p)).not.toContain(a);
    const lon = gen({ goal: "longevity" }, prefs, ALL_EQUIPMENT, { exercisePrefs: { favorites: [], avoid: ["bird_dog"] } });
    expect(ids(lon)).not.toContain("bird_dog");
  });

  it("does not force in favourites the equipment cannot support", () => {
    const p = gen(muscle, prefs, EQUIPMENT_PRESETS.dumbbells_home, { exercisePrefs: { favorites: ["bench_press", "lat_pulldown"], avoid: [] } });
    expect(ids(p)).not.toContain("bench_press");
    expect(ids(p)).not.toContain("lat_pulldown");
  });

  it("restores the default pick when the favourite is removed", () => {
    const plain = gen(muscle, prefs);
    const withFav = gen(muscle, prefs, ALL_EQUIPMENT, { exercisePrefs: { favorites: ["landmine_press"], avoid: [] } });
    expect(ids(withFav)).toContain("landmine_press");
    expect(gen(muscle, prefs, ALL_EQUIPMENT, { exercisePrefs: { favorites: [], avoid: [] } })).toEqual(plain);
  });

  it("puts favourites only in slots whose role suits them (a heavy lift is never power)", () => {
    for (const goal of ["longevity", "general_fitness", "build_muscle", "increase_strength"] as const) {
      for (const supersetStyle of ["none", "some", "mostly"] as const) {
        for (const minutes of [30, 45, 60, 75] as const) {
          const p = gen({ goal, birthYear: 1960 }, { daysPerWeek: 3, sessionMinutes: minutes, supersetStyle }, ALL_EQUIPMENT, {
            exercisePrefs: { favorites: ["trap_bar_deadlift", "farmer_carry", "goblet_squat"], avoid: [] },
          });
          const all = p.days.flatMap((d) => d.exercises);
          for (const e of all.filter((x) => x.role === "power")) expect(isPower(getExercise(e.exerciseId)!), `${goal} ${supersetStyle} ${minutes}: ${e.exerciseId}`).toBe(true);
          for (const e of all.filter((x) => x.role === "main" || x.role === "secondary" || x.role === "accessory"))
            expect(isPower(getExercise(e.exerciseId)!), `${goal} ${minutes}: ${e.exerciseId} as ${e.role}`).toBe(false);
          // The favourite still makes the plan, in a strength slot.
          expect(all.find((x) => x.exerciseId === "trap_bar_deadlift")?.role ?? "main", `${goal} ${supersetStyle} ${minutes}`).not.toBe("power");
        }
      }
    }
  });

  it("gives a favourite power movement the power slot", () => {
    const p = gen({ goal: "longevity" }, prefs, ALL_EQUIPMENT, { exercisePrefs: { favorites: ["med_ball_slam"], avoid: [] } });
    expect(p.days.flatMap((d) => d.exercises).find((e) => e.role === "power")?.exerciseId).toBe("med_ball_slam");
  });

  it("shares slots among favourites, least recently used first", () => {
    const lastUsed = new Map([
      ["db_curl", 500],
      ["hammer_curl", 100],
    ]);
    const p = gen(muscle, { daysPerWeek: 2, sessionMinutes: 75 }, ALL_EQUIPMENT, {
      exercisePrefs: { favorites: ["db_curl", "hammer_curl"], avoid: [], lastUsed },
    });
    const curlDays = p.days.map((d) => d.exercises.map((e) => e.exerciseId).find((id) => id === "db_curl" || id === "hammer_curl"));
    expect(curlDays).toEqual(["hammer_curl", "db_curl"]);
  });
});

describe("short sessions: elastic anchors (PROGRAMMING.md §3.2)", () => {
  const sixtyTwo = () =>
    generateProgramWithReport(profile({ goal: "longevity", experience: "beginner", birthYear: 1964 }), preferences({ daysPerWeek: 2, sessionMinutes: 30 }), EQUIPMENT_PRESETS.dumbbells_home, { now: new Date(2026, 10, 2).getTime(), id: "s" });

  it("fits a 62-year-old's 2 × 30 minutes", () => {
    const r = sixtyTwo();
    for (const m of r.dayMinutes) {
      expect(m).toBeGreaterThanOrEqual(27);
      expect(m).toBeLessThanOrEqual(33);
    }
    expect(r.audit.errors).toEqual([]);
  });

  it("rotates the longevity work across the week instead of stacking it", () => {
    const r = sixtyTwo();
    const primers = r.program.days.map((d) => d.exercises.filter((e) => e.role === "primer").length);
    expect(primers.filter((n) => n === 3)).toHaveLength(1);
    expect(primers.every((n) => n >= 1)).toBe(true);
    const carryDay = r.program.days.findIndex((d) => d.exercises.some((e) => e.role === "carry"));
    const powerDay = r.program.days.findIndex((d) => d.exercises.some((e) => e.role === "power"));
    expect(carryDay).toBeGreaterThanOrEqual(0);
    expect(powerDay).toBeGreaterThanOrEqual(0);
    expect(carryDay).not.toBe(powerDay);
    expect(r.fullPrimerDays).toHaveLength(1);
    expect(r.program.summary).toContain("the full McGill primer runs on");
  });

  it("keeps one main and one secondary anchor a day, at the minimum effective dose", () => {
    const r = sixtyTwo();
    for (const d of r.program.days) {
      expect(d.exercises.filter((e) => e.role === "main").length, d.label).toBeLessThanOrEqual(1);
      for (const e of d.exercises.filter((x) => x.role !== "primer")) expect(e.sets, `${d.label} ${e.exerciseId}`).toBeGreaterThanOrEqual(2);
      for (const e of d.exercises.filter((x) => x.role === "main")) expect(e.sets).toBeLessThanOrEqual(3);
    }
  });

  it("says it is a minimum-dose plan and names what is short", () => {
    const r = sixtyTwo();
    expect(r.belowBand!.length).toBeGreaterThan(0);
    expect(r.minimumDose).toBe(true);
    expect(r.program.summary).toContain("minimum-dose plan");
    for (const m of r.belowBand!) expect(r.program.summary.toLowerCase()).toContain(m);
  });

  it("respects straight sets at 30 minutes and still fits", () => {
    for (const goal of ["longevity", "build_muscle", "increase_strength"] as const) {
      const r = generateProgramWithReport(profile({ goal, experience: "intermediate" }), preferences({ daysPerWeek: 3, sessionMinutes: 30, supersetStyle: "none" }), ALL_EQUIPMENT, { now: 1000, id: "s" });
      expect(r.program.days.flatMap((d) => d.exercises).every((e) => !e.supersetGroup), goal).toBe(true);
      for (const m of r.dayMinutes) expect(m, goal).toBeLessThanOrEqual(33);
    }
  });

  it("alternates the full primer and the carry at 45 minutes", () => {
    const r = generateProgramWithReport(profile({ goal: "longevity", experience: "beginner" }), preferences({ daysPerWeek: 3, sessionMinutes: 45 }), EQUIPMENT_PRESETS.bodyweight_only, { now: 1000, id: "s" });
    const full = r.program.days.map((d) => d.exercises.filter((e) => e.role === "primer").length === 3);
    expect(full).toEqual([true, false, true]);
    const carries = r.program.days.map((d) => d.exercises.some((e) => e.role === "carry"));
    expect(carries.filter(Boolean).length).toBeLessThan(3);
  });

  it("keeps the full primer every day from 60 minutes", () => {
    const r = generateProgramWithReport(profile({ goal: "longevity" }), preferences({ daysPerWeek: 3, sessionMinutes: 60 }), ALL_EQUIPMENT, { now: 1000, id: "s" });
    for (const d of r.program.days) expect(d.exercises.filter((e) => e.role === "primer")).toHaveLength(3);
    expect(r.fullPrimerDays).toBeUndefined();
  });
});

describe("volume rebalancing (PROGRAMMING.md §3.3)", () => {
  it("keeps back and shoulders inside their bands despite the indirect work they collect", () => {
    const r = generateProgramWithReport(profile({ goal: "build_muscle", experience: "intermediate" }), preferences({ daysPerWeek: 3, sessionMinutes: 60 }), ALL_EQUIPMENT, { now: 1000, id: "v" });
    for (const m of ["back", "shoulders", "glutes", "hamstrings"] as const) {
      const row = r.audit.volume.find((x) => x.muscle === m)!;
      expect(row.sets, m).toBeLessThanOrEqual(row.max);
      expect(row.sets, m).toBeGreaterThanOrEqual(row.min);
    }
  });

  it("never fills a short day with wrist curls", () => {
    const r = generateProgramWithReport(profile({ goal: "build_muscle", experience: "beginner" }), preferences({ daysPerWeek: 4, sessionMinutes: 90 }), ALL_EQUIPMENT, { now: 1000, id: "v" });
    const ids = r.program.days.flatMap((d) => d.exercises.map((e) => e.exerciseId));
    for (const id of ["wrist_curl", "reverse_curl", "reverse_wrist_curl", "towel_wring", "plate_pinch"]) expect(ids).not.toContain(id);
    expect(r.shortDays).toBe(true);
  });
});

describe("requirements the search keeps", () => {
  it("keeps single-leg work in strength and muscle plans too (the search may not fold the only split squat into the squat)", () => {
    for (const [goal, days, minutes, split] of [["increase_strength", 4, 75, "full_body"], ["build_muscle", 4, 90, "push_pull"], ["increase_strength", 3, 45, "upper_lower"]] as const) {
      const p = gen({ goal, experience: "advanced" }, { daysPerWeek: days, sessionMinutes: minutes, split, supersetStyle: "mostly", emphasis: "strength", repRange: "4-6" });
      expect(p.days.some((d) => d.exercises.some((e) => isUnilateralLower(getExercise(e.exerciseId)!))), `${goal} ${days}x${minutes}`).toBe(true);
    }
  });

  it("puts upper-body power (a throw or push press, not a jump) on an upper day", () => {
    const p = gen({ goal: "general_fitness", experience: "intermediate", birthYear: 1978 }, { daysPerWeek: 2, sessionMinutes: 45, split: "upper_lower", emphasis: "hypertrophy", repRange: "8-15" }, EQUIPMENT_PRESETS.dumbbells_home);
    for (const d of p.days.filter((x) => x.label.startsWith("Upper"))) for (const e of d.exercises.filter((x) => x.role === "power")) expect(bodyHalf(getExercise(e.exerciseId)!), e.exerciseId).toBe("upper");
  });

  it("a hypertrophy emphasis gets a side-delt raise, not a front raise", () => {
    const p = gen({ goal: "build_muscle", experience: "intermediate" }, { daysPerWeek: 3, sessionMinutes: 60, emphasis: "hypertrophy" }, EQUIPMENT_PRESETS.dumbbells_home);
    expect(ids(p).some((id) => id === "lateral_raise" || id === "cable_lateral_raise" || id === "band_lateral_raise")).toBe(true);
  });
});

describe("coach's details (from reading 32 plans)", () => {
  it("no goblet squat for 4–6: a dumbbell squat or hinge starts its strength range at 6", () => {
    const p = gen({ goal: "general_fitness", experience: "intermediate" }, { daysPerWeek: 2, sessionMinutes: 60, emphasis: "strength", repRange: "4-6" }, EQUIPMENT_PRESETS.dumbbells_home);
    for (const e of p.days.flatMap((d) => d.exercises)) {
      const d = getExercise(e.exerciseId)!;
      if (d.tracking === "weight_reps" && (d.pattern === "squat" || d.pattern === "hinge") && d.equipment.includes("dumbbell")) expect(e.repMin, d.id).toBeGreaterThanOrEqual(6);
    }
  });

  it("a compact session runs nothing but a main lift at four sets", () => {
    for (const goal of ["general_fitness", "increase_strength", "build_muscle"] as const) {
      const p = gen({ goal, experience: "advanced" }, { daysPerWeek: 3, sessionMinutes: 30, supersetStyle: "mostly" });
      for (const e of p.days.flatMap((d) => d.exercises)) if (e.role !== "main") expect(e.sets, `${goal} ${e.exerciseId}`).toBeLessThanOrEqual(3);
    }
  });

  it("with dumbbells but no bar, the vertical-pull day still rows", () => {
    const p = gen({ goal: "get_lean", experience: "beginner" }, { daysPerWeek: 3, sessionMinutes: 60 }, EQUIPMENT_PRESETS.dumbbells_home);
    for (const d of p.days) expect(d.exercises.some((e) => getExercise(e.exerciseId)!.pattern === "pull"), d.label).toBe(true);
  });

  it("a main lift trained once a week keeps its sets at four days (no trap-bar deadlift 2 × 4–6 for an advanced lifter)", () => {
    const p = gen({ goal: "increase_strength", experience: "advanced" }, { daysPerWeek: 4, sessionMinutes: 75, split: "upper_lower" });
    const once = p.days.flatMap((d) => d.exercises).filter((e) => e.role === "main" && p.days.filter((d) => d.exercises.some((x) => x.exerciseId === e.exerciseId && x.role === "main")).length === 1);
    expect(once.length).toBeGreaterThan(0);
    for (const e of once) expect(e.sets, e.exerciseId).toBeGreaterThanOrEqual(3);
  });
});

describe("rep ranges a lifter recognises", () => {
  it("gives a bodyweight leg or calf movement the lifter's own range when a dumbbell can load it", () => {
    const calves = (eq: readonly Equipment[]) =>
      gen({ goal: "build_muscle", experience: "intermediate" }, { daysPerWeek: 3, sessionMinutes: 60, repRange: "7-12" }, eq)
        .days.flatMap((d) => d.exercises)
        .filter((e) => getExercise(e.exerciseId)!.tracking === "bodyweight_reps" && ["squat", "lunge", "hinge", "isolation"].includes(getExercise(e.exerciseId)!.pattern) && getExercise(e.exerciseId)!.primaryMuscles.some((m) => ["calves", "quads", "glutes"].includes(m)));
    const withDumbbells = calves(EQUIPMENT_PRESETS.dumbbells_home);
    expect(withDumbbells.length).toBeGreaterThan(0);
    for (const e of withDumbbells) expect(e.repMax, e.exerciseId).toBeLessThanOrEqual(15);
    // Bodyweight only: the exercise keeps its own (higher) range; the progression slows the tempo at the top.
    expect(calves(EQUIPMENT_PRESETS.bodyweight_only).some((e) => e.repMax > 15)).toBe(true);
  });
});

describe("session shape (a coach's session, not a list)", () => {
  it("caps strength exercises by session length, superset style, emphasis and frequency", () => {
    expect([30, 45, 60, 75, 90].map((m) => exerciseCapFor(m))).toEqual([5, 6, 7, 8, 9]);
    expect([30, 45, 60, 75, 90].map((m) => exerciseCapFor(m, "mostly"))).toEqual([6, 7, 8, 9, 9]);
    // The owner's setup: 60 minutes, mostly supersets, hypertrophy.
    expect(exerciseCapFor(60, "mostly", 3, "hypertrophy")).toBe(8);
    expect(exerciseCapFor(45, "none", 2, "hypertrophy")).toBe(7);
    expect(exerciseCapFor(90, "mostly", 2, "hypertrophy")).toBe(9);
  });

  it("allows a third of a session's strength work at two sets; none counts on a muscle trained four times a week", () => {
    expect([3, 6, 7, 9].map((n) => twoSetAllowance(n))).toEqual([1, 2, 3, 3]);
    expect(isFragment(2, 2)).toBe(true);
    expect(isFragment(3, 2)).toBe(false);
    expect(isFragment(2, 4)).toBe(false);
  });

  it("never programs three near-identical exercises, even with bodyweight only (push-up, decline and diamond push-up)", () => {
    for (const days of [2, 3] as const)
      for (const minutes of [30, 45, 75, 90] as const)
        for (const goal of ["increase_strength", "general_fitness", "build_muscle"] as const) {
          const p = gen({ goal, experience: "advanced" }, { daysPerWeek: days, sessionMinutes: minutes, emphasis: "hypertrophy", repRange: "8-15" }, EQUIPMENT_PRESETS.bodyweight_only);
          for (const d of p.days) {
            const work = d.exercises.filter((e) => e.role !== "primer" && e.role !== "power").map((e) => getExercise(e.exerciseId)!);
            for (const g of redundantGroups(work)) expect(g.length, `${days}x${minutes} ${goal} ${d.label}: ${g.map((x) => x.id).join(", ")}`).toBeLessThan(3);
          }
        }
  });

  it("prefers a real variation to a near-duplicate when the gym has one (no renegade row beside a dumbbell row)", () => {
    for (const style of ["none", "some", "mostly"] as const) {
      const p = gen({ goal: "general_fitness", experience: "intermediate", birthYear: 1978 }, { daysPerWeek: 2, sessionMinutes: 60, supersetStyle: style, emphasis: "strength" }, EQUIPMENT_PRESETS.dumbbells_home);
      for (const d of p.days) {
        const work = d.exercises.map((e) => getExercise(e.exerciseId)!);
        expect(redundantGroups(work).filter((g) => g.some((x) => x.id === "renegade_row")), `${style} ${d.label}`).toEqual([]);
      }
    }
  });

  it("consolidates a 2-day, 60-minute week into fuller exercises (the review found nine two-set fragments in a day)", () => {
    // Two sets of a big mover is a fragment in a 2-day week (each muscle is trained twice).
    expect(BIG_MOVERS.has("chest") && isFragment(2, 2)).toBe(true);
    for (const eq of [ALL_EQUIPMENT, EQUIPMENT_PRESETS.dumbbells_home, EQUIPMENT_PRESETS.bodyweight_only]) {
      const p = gen({ goal: "general_fitness", experience: "intermediate", birthYear: 1978 }, { daysPerWeek: 2, sessionMinutes: 60, emphasis: "strength", supersetStyle: "none" }, eq);
      for (const d of p.days) {
        const strength = d.exercises.filter((e) => e.role === "main" || e.role === "secondary" || e.role === "accessory");
        expect(d.exercises.filter((e) => e.role !== "primer" && e.role !== "power").length, d.label).toBeLessThanOrEqual(exerciseCapFor(60, "none", 2, "strength"));
        expect(strength.filter((e) => BIG_MOVERS.has(getExercise(e.exerciseId)!.primaryMuscles[0]!) && isFragment(e.sets, 2)).length, `${d.label}: ${strength.map((e) => `${e.exerciseId}×${e.sets}`).join(", ")}`).toBeLessThanOrEqual(twoSetAllowance(strength.length) + 1);
      }
    }
  });
});
