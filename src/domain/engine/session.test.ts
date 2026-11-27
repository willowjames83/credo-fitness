import { describe, expect, it } from "vitest";
import { ALL_EQUIPMENT, EQUIPMENT_PRESETS, getExercise, isAvailable } from "../catalog/exercises";
import { getProgramTemplate, instantiateProgram } from "../catalog/programs";
import { at, emptyData, gym, preferences, profile, setting, uid, workout } from "../testing/fixtures";
import type { Program, ProgramState, UserData } from "../types";
import { FAVORITE_RATIONALE } from "./generator";
import { DELOAD_VOLUME, advanceProgramState, buildWorkout, estimateDurationMin, isDeloadWeek, nextSession, swapExercise } from "./session";

const NOW = at(2026, 3, 2, 18);
const newId = () => uid("gen");

function setup(over: Partial<UserData> = {}, programId = "attia_strength_4day"): { data: UserData; program: Program } {
  const program = instantiateProgram(getProgramTemplate(programId)!, 0, { id: "p1" });
  const state: ProgramState = { id: "me", createdAt: 0, updatedAt: 0, activeProgramId: "p1", startedAt: 0, week: 1, nextDayIndex: 0 };
  const data = emptyData({
    profile: profile(),
    preferences: preferences({ variety: "low" }),
    gymProfiles: [gym([...ALL_EQUIPMENT])],
    programs: [program],
    programState: state,
    ...over,
  });
  return { data, program };
}

describe("deloads and program state", () => {
  it("schedules a deload after each block", () => {
    expect([1, 2, 3, 4, 5, 6, 10].map((w) => isDeloadWeek(w, 4))).toEqual([false, false, false, false, true, false, true]);
    expect(isDeloadWeek(5, 0)).toBe(false);
  });

  it("advances day by day and wraps into a new week", () => {
    const { data, program } = setup();
    let s = data.programState!;
    for (let i = 0; i < 4; i++) s = advanceProgramState(s, program, 10);
    expect(s).toMatchObject({ week: 2, nextDayIndex: 0, updatedAt: 10 });
    expect(advanceProgramState(s, program).nextDayIndex).toBe(1);
  });

  it("finds the next session", () => {
    const { data, program } = setup();
    const n = nextSession(data, NOW)!;
    expect(n.day.id).toBe(program.days[0]!.id);
    expect(n.week).toBe(1);
    expect(n.isDeload).toBe(false);
    const later = nextSession({ ...data, programState: { ...data.programState!, week: 5, nextDayIndex: 2 } }, NOW)!;
    expect(later.dayIndex).toBe(2);
    expect(later.isDeload).toBe(true);
    expect(nextSession({ ...data, programState: null }, NOW)).toBeNull();
    expect(nextSession({ ...data, programs: [] }, NOW)).toBeNull();
  });
});

describe("buildWorkout", () => {
  it("builds an active workout with loads, rationale and warm-ups for the first two compounds", () => {
    const { data, program } = setup();
    const day = program.days[0]!; // Upper Strength
    const w = buildWorkout(data, { programDay: day, now: NOW, newId });
    expect(w.status).toBe("active");
    expect(w.programId).toBe("p1");
    expect(w.programDayId).toBe(day.id);
    expect(w.programWeek).toBe(1);
    expect(w.bodyMassKg).toBe(84);
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(day.exercises.map((e) => e.exerciseId));
    const bench = w.exercises.find((e) => e.exerciseId === "bench_press")!;
    expect(bench.recommendedKg).toBeGreaterThan(20);
    expect(bench.rationale).toBeTruthy();
    expect(bench.sets.filter((s) => s.kind === "warmup")).toHaveLength(2);
    expect(bench.sets.filter((s) => s.kind === "working")).toHaveLength(4);
    expect(bench.sets.every((s) => s.completedAt == null)).toBe(true);
    const warmed = w.exercises.filter((e) => e.sets.some((s) => s.kind === "warmup")).map((e) => e.exerciseId);
    expect(warmed).toEqual(["bench_press", "barbell_row"]);
    // Timed and carried work get durations and distances.
    expect(w.exercises.find((e) => e.exerciseId === "side_plank")!.sets[0]!.durationS).toBe(20);
    expect(w.exercises.find((e) => e.exerciseId === "farmer_carry")!.sets[0]!.distanceM).toBe(40);
    expect(w.exercises.find((e) => e.exerciseId === "barbell_curl")).toBeUndefined();
  });

  it("uses history to progress the load", () => {
    const { data, program } = setup();
    const past = workout(at(2026, 2, 27), [{ id: "bench_press", sets: [[80, 6], [80, 6], [80, 6], [80, 6]], rir: 2, target: { repMin: 4, repMax: 6 } }]);
    const w = buildWorkout({ ...data, workouts: [past] }, { programDay: program.days[0]!, now: NOW, newId });
    expect(w.exercises.find((e) => e.exerciseId === "bench_press")!.recommendedKg).toBe(82.5);
  });

  it("cuts sets by 40% in a deload week", () => {
    const { data, program } = setup();
    const w = buildWorkout(data, { programDay: program.days[0]!, now: NOW, newId, week: 5 });
    expect(w.name).toContain("Deload");
    const bench = w.exercises.find((e) => e.exerciseId === "bench_press")!;
    expect(bench.target.sets).toBe(Math.round(4 * DELOAD_VOLUME));
    expect(bench.notes).toContain("Deload");
  });

  it("swaps exercises the gym cannot support", () => {
    const { data, program } = setup({ gymProfiles: [gym([...EQUIPMENT_PRESETS.dumbbells_home])] });
    const w = buildWorkout(data, { programDay: program.days[0]!, now: NOW, newId });
    for (const e of w.exercises) expect(isAvailable(getExercise(e.exerciseId)!, EQUIPMENT_PRESETS.dumbbells_home), e.exerciseId).toBe(true);
    const swapped = w.exercises.find((e) => e.rationale?.includes("not available"));
    expect(swapped).toBeDefined();
  });

  it("rotates accessories after three weeks on medium variety, never staples", () => {
    const { data, program } = setup({ preferences: preferences({ variety: "medium" }) });
    const w = buildWorkout(data, { programDay: program.days[0]!, now: NOW, newId, week: 4 });
    expect(w.exercises.map((e) => e.exerciseId)).toContain("bench_press");
    expect(w.exercises.map((e) => e.exerciseId)).not.toContain("db_ohp");
  });

  it("puts favourites in and says why", () => {
    const { data, program } = setup({ exerciseSettings: [setting("band_face_pull", { favorite: true })] });
    const w = buildWorkout(data, { programDay: program.days[0]!, now: NOW, newId });
    const fav = w.exercises.find((e) => e.exerciseId === "band_face_pull")!;
    expect(fav).toBeDefined();
    expect(fav.rationale).toContain(FAVORITE_RATIONALE);
    expect(fav.rationale!.length).toBeGreaterThan(FAVORITE_RATIONALE.length + 2);
  });

  it("keeps an avoided exercise the user explicitly put in their program", () => {
    const { data, program } = setup({ exerciseSettings: [setting("face_pull", { avoid: true })] });
    const w = buildWorkout(data, { programDay: program.days[0]!, now: NOW, newId });
    expect(w.exercises.map((e) => e.exerciseId)).toContain("face_pull");
  });
});

describe("swapExercise", () => {
  it("replaces one exercise with fresh sets and a new load", () => {
    const { data, program } = setup();
    const w = buildWorkout(data, { programDay: program.days[0]!, now: NOW, newId });
    const bench = w.exercises.find((e) => e.exerciseId === "bench_press")!;
    const s = swapExercise(w, bench.id, "db_bench_press", { data, now: NOW + 1, newId });
    const db = s.exercises.find((e) => e.exerciseId === "db_bench_press")!;
    expect(s.exercises).toHaveLength(w.exercises.length);
    expect(db.target).toEqual(bench.target);
    expect(db.rationale).toContain("Swapped in for Bench Press");
    expect(db.recommendedKg).toBeGreaterThan(0);
    expect(db.recommendedKg).toBeLessThan(bench.recommendedKg!);
    expect(s.updatedAt).toBe(NOW + 1);
    expect(swapExercise(w, "missing", "db_bench_press", { data, now: NOW, newId })).toBe(w);
  });
});

describe("estimateDurationMin", () => {
  it("estimates library sessions in a sensible range", () => {
    for (const id of ["longevity_foundations_3day", "attia_strength_4day", "starting_strength_3day", "strength_4day"]) {
      const t = getProgramTemplate(id)!;
      for (const d of t.days) {
        const m = estimateDurationMin(d.exercises);
        expect(m, `${id}/${d.id}`).toBeGreaterThanOrEqual(15);
        expect(m, `${id}/${d.id}`).toBeLessThanOrEqual(110);
      }
    }
  });

  it("counts supersets as shared rest and ignores skipped work", () => {
    const a = { exerciseId: "barbell_curl", sets: 3, repMin: 10, repMax: 12, restS: 60 };
    const b = { exerciseId: "tricep_pushdown", sets: 3, repMin: 10, repMax: 12, restS: 60 };
    const straight = estimateDurationMin([a, b]);
    const superset = estimateDurationMin([
      { ...a, supersetGroup: "A" },
      { ...b, supersetGroup: "A" },
    ]);
    expect(superset).toBeLessThan(straight);
    const { data, program } = setup();
    const w = buildWorkout(data, { programDay: program.days[0]!, now: NOW, newId });
    const skipped = { ...w, exercises: w.exercises.map((e) => ({ ...e, skipped: true })) };
    expect(estimateDurationMin(skipped.exercises)).toBe(1);
    expect(estimateDurationMin(w.exercises)).toBeGreaterThan(30);
  });
});
