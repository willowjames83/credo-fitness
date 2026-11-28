import { describe, expect, it } from "vitest";
import { ALL_EQUIPMENT, EQUIPMENT_PRESETS, getExercise, isAvailable } from "../catalog/exercises";
import { getProgramTemplate, instantiateProgram } from "../catalog/programs";
import { at, emptyData, gym, preferences, profile, setting, uid, workout } from "../testing/fixtures";
import type { Program, ProgramState, UserData } from "../types";
import { FAVORITE_RATIONALE, generateProgram } from "./generator";
import { DELOAD_VOLUME, advanceProgramState, dayRangesFor, applyReadiness, buildWorkout, estimateDurationMin, isDeloadWeek, nextSession, swapExercise } from "./session";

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
    // Deloads now come from the logged calendar weeks, not the week counter (see block.test.ts):
    // with nothing logged there is nothing to deload from.
    expect(later.isDeload).toBe(false);
    expect(later.deload.weekInBlock).toBe(1);
    expect(later.layoff.tier).toBe("none");
    expect(nextSession({ ...data, programState: null }, NOW)).toBeNull();
    expect(nextSession({ ...data, programs: [] }, NOW)).toBeNull();
  });
});

describe("buildWorkout", () => {
  it("builds an active workout with per-set targets, rationale and scaled warm-ups", () => {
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
    // §3.7: a first bench at ~0.6× bodyweight gets one ramp set (60% × 5).
    expect(bench.sets.filter((s) => s.kind === "warmup")).toHaveLength(1);
    expect(bench.sets.filter((s) => s.kind === "working")).toHaveLength(4);
    for (const s of bench.sets.filter((x) => x.kind === "working")) {
      expect(s.targetReps).toBe(5);
      expect(s.targetRir).toBe(3); // first exposure: 2–3 in reserve
    }
    expect(bench.role).toBe("main");
    expect(bench.progression).toBe("double");
    expect(w.isDeload).toBe(false);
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
    const past = workout(at(2026, 2, 27), [{ id: "bench_press", sets: [[80, 8], [80, 8], [80, 8], [80, 8]], rir: 2, target: { repMin: 5, repMax: 8 } }]);
    const w = buildWorkout({ ...data, workouts: [past] }, { programDay: program.days[0]!, now: NOW, newId });
    expect(w.exercises.find((e) => e.exerciseId === "bench_press")!.recommendedKg).toBe(82.5);
  });

  it("gives every exercise a one-line reason beside the full rationale", () => {
    const { data, program } = setup();
    const past = workout(at(2026, 2, 27), [{ id: "bench_press", sets: [[80, 8], [80, 8], [80, 8], [80, 8]], rir: 2, target: { repMin: 5, repMax: 8 } }]);
    const w = buildWorkout({ ...data, workouts: [past] }, { programDay: program.days[0]!, now: NOW, newId });
    for (const e of w.exercises) {
      expect(e.rationaleShort).toBeTruthy();
      expect(e.rationaleShort!.length).toBeLessThanOrEqual(60);
    }
    const low = applyReadiness(w, "low", { data });
    expect(low.exercises.some((e) => /eased today|Eased today|one set fewer|One set fewer/.test(e.rationaleShort ?? ""))).toBe(true);
  });

  it("halves the sets, lightens loads and adds reserve in a deload", () => {
    const { data, program } = setup();
    const normal = buildWorkout(data, { programDay: program.days[0]!, now: NOW, newId });
    const w = buildWorkout(data, { programDay: program.days[0]!, now: NOW, newId, isDeload: true });
    expect(w.name).toContain("Deload");
    expect(w.isDeload).toBe(true);
    const bench = w.exercises.find((e) => e.exerciseId === "bench_press")!;
    const normalBench = normal.exercises.find((e) => e.exerciseId === "bench_press")!;
    expect(bench.target.sets).toBe(Math.round(4 * DELOAD_VOLUME));
    expect(bench.recommendedKg!).toBeLessThan(normalBench.recommendedKg!);
    expect(bench.sets.filter((s) => s.kind === "working").every((s) => (s.targetRir ?? 0) >= 4)).toBe(true);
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

describe("low readiness cuts sets at the session level", () => {
  // The owner's configuration: full body, 3 days, hypertrophy, 7–12, mostly supersets (2-set exercises).
  const owner = () => {
    const program = generateProgram(
      profile({ goal: "build_muscle", experience: "intermediate" }),
      preferences({ daysPerWeek: 3, sessionMinutes: 60, split: "full_body", emphasis: "hypertrophy", repRange: "7-12", supersetStyle: "mostly" }),
      ALL_EQUIPMENT,
      { now: 0, id: "p1" },
    );
    const data = emptyData({ profile: profile({ goal: "build_muscle" }), preferences: preferences({ variety: "low" }), gymProfiles: [gym([...ALL_EQUIPMENT])], programs: [program], programState: { id: "me", createdAt: 0, updatedAt: 0, activeProgramId: "p1", startedAt: 0, week: 1, nextDayIndex: 0 } });
    return { data, program };
  };
  const working = (w: { exercises: Array<{ sets: Array<{ kind: string }>; role?: string | null }> }) =>
    w.exercises.filter((e) => e.role !== "primer" && e.role !== "power").reduce((a, e) => a + e.sets.filter((s) => s.kind === "working").length, 0);

  it("removes at most ~25% of the working sets, only from exercises with 3+ sets, accessories first, and keeps +1 in reserve", () => {
    for (const build of [owner, () => setup()]) {
      const { data, program } = build();
      for (const day of program.days) {
        const normal = buildWorkout(data, { programDay: day, now: NOW, newId });
        for (const low of [buildWorkout(data, { programDay: day, now: NOW, newId, readiness: "low" }), applyReadiness(normal, "low", { data })]) {
          const before = working(normal);
          const after = working(low);
          expect(before - after, `${day.label}: ${before} → ${after}`).toBeLessThanOrEqual(Math.floor(before * 0.25));
          low.exercises.forEach((e, i) => {
            const n0 = normal.exercises[i]!.sets.filter((s) => s.kind === "working").length;
            const n1 = e.sets.filter((s) => s.kind === "working").length;
            if (n0 < 3) expect(n1, e.exerciseId).toBe(n0);
            else expect(n0 - n1).toBeLessThanOrEqual(1);
            const r0 = normal.exercises[i]!.sets.find((s) => s.kind === "working")?.targetRir;
            const r1 = e.sets.find((s) => s.kind === "working")?.targetRir;
            if (r0 != null && r1 != null) expect(r1, e.exerciseId).toBe(r0 + 1);
          });
          // Accessories lose a set before any main lift does.
          const cut = (role: string) => low.exercises.some((e, i) => e.role === role && e.sets.filter((s) => s.kind === "working").length < normal.exercises[i]!.sets.filter((s) => s.kind === "working").length);
          const accessoryLeft = low.exercises.some((e, i) => e.role === "accessory" && normal.exercises[i]!.sets.filter((s) => s.kind === "working").length >= 3 && !cut("accessory"));
          if (cut("main")) expect(accessoryLeft).toBe(false);
        }
      }
    }
  });

  it("barely changes a session built from 2-set exercises", () => {
    const { data, program } = owner();
    for (const day of program.days) {
      const normal = buildWorkout(data, { programDay: day, now: NOW, newId });
      const low = buildWorkout(data, { programDay: day, now: NOW, newId, readiness: "low" });
      expect(working(low) / working(normal), day.label).toBeGreaterThanOrEqual(0.75);
    }
  });
});

describe("readiness and layoffs", () => {
  it("applyReadiness('low') drops a set and adds a rep in reserve; 'great' changes nothing", () => {
    const { data, program } = setup();
    const w = buildWorkout(data, { programDay: program.days[0]!, now: NOW, newId });
    const low = applyReadiness(w, "low", { data });
    const bench = (x: typeof w) => x.exercises.find((e) => e.exerciseId === "bench_press")!;
    expect(bench(low).sets.filter((s) => s.kind === "working").length).toBeLessThanOrEqual(4);
    expect(bench(low).sets.find((s) => s.kind === "working")!.targetRir).toBe((bench(w).sets.find((s) => s.kind === "working")!.targetRir ?? 0) + 1);
    expect(bench(low).recommendedKg!).toBeLessThanOrEqual(bench(w).recommendedKg!);
    expect(low.readiness).toBe("low");
    const great = applyReadiness(w, "great", { data });
    expect(great.exercises).toEqual(w.exercises);
    expect(great.readiness).toBe("great");
  });

  it("nextSession reports a layoff by days since the last strength session", () => {
    const { data, program } = setup();
    const past = workout(NOW - 30 * 86_400_000, [{ id: "bench_press", sets: [[80, 8], [80, 8]] }], { programId: program.id });
    const n = nextSession({ ...data, workouts: [past] }, NOW)!;
    expect(n.layoff).toMatchObject({ tier: "medium", loadCut: 0.2 });
    expect(n.isDeload).toBe(false);
    const w = buildWorkout({ ...data, workouts: [past] }, { programDay: program.days[0]!, now: NOW, newId });
    const bench = w.exercises.find((e) => e.exerciseId === "bench_press")!;
    expect(bench.rationale).toContain("Welcome back");
    expect(bench.recommendedKg!).toBeLessThanOrEqual(80 * 0.8);
  });
});

describe("dayRangesFor", () => {
  it("maps each plan day an exercise is on to its rep range there", () => {
    const p = generateProgram(profile(), preferences({ daysPerWeek: 3 }), ALL_EQUIPMENT, { now: at(2026, 1, 5), id: "p" });
    const pe = p.days[0]!.exercises.find((e) => e.role === "main")!;
    const ranges = dayRangesFor([p], pe.exerciseId);
    expect(ranges.get(p.days[0]!.id)).toEqual({ repMin: pe.repMin, repMax: pe.repMax });
    expect(dayRangesFor([{ ...p, deletedAt: 1 }], pe.exerciseId).size).toBe(0);
  });
});
