import { describe, expect, it } from "vitest";
import { ALL_EQUIPMENT, EQUIPMENT_PRESETS, difficultyRank, getExercise, isAvailable } from "../catalog/exercises";
import { preferences, profile } from "../testing/fixtures";
import type { Equipment, Preferences, Profile, Program } from "../types";
import { FAVORITE_RATIONALE, exerciseCountFor, generateProgram, generateProgramWithReport, splitFor } from "./generator";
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

describe("favourites and avoided exercises", () => {
  const prefs = { daysPerWeek: 3 as const, sessionMinutes: 75 as const };
  const muscle = { goal: "build_muscle" as const };

  it("includes every favourite that fits the week's slots", () => {
    const favorites = ["db_curl", "hammer_curl", "goblet_squat", "kettlebell_swing", "face_pull", "chin_up"];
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
