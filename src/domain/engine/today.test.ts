import { describe, expect, it } from "vitest";
import { ALL_EQUIPMENT, EQUIPMENT_PRESETS, getExercise, isAvailable } from "../catalog/exercises";
import { preferences, profile, setting, workout as workoutFixture } from "../testing/fixtures";
import type { GymProfile, UserData, Workout } from "../types";
import { addDays, startOfIsoWeek } from "../units";
import { weekVolume } from "../selectors/volume";
import { buildWorkout, nextSession } from "./session";
import { runSimulation } from "./simulate";
import { estimateSessionMinutes } from "./time";
import { autoFocus, FILL_TOLERANCE_MIN, fitWorkoutToTime, focusDay, oneOffLengths, oneOffSession, TODAY_MINUTES, type ConcreteFocus } from "./today";
import { exerciseCapFor } from "./generator";
import { bodyHalf, redundantGroups } from "./roles";

const START = new Date(2026, 0, 5, 7).getTime(); // Monday
const sim = runSimulation({
  profile: profile({ birthYear: 1986, experience: "intermediate", goal: "longevity" }),
  preferences: preferences({ daysPerWeek: 3, sessionMinutes: 60, supersetStyle: "some" }),
  equipment: ALL_EQUIPMENT,
  start: START,
  weeks: 4,
});
const base: UserData = sim.data;
/** Saturday of week 4, after three sessions that week. */
const SAT = addDays(START, 3 * 7 + 5) + 10 * 3_600_000;
let n = 0;
const newId = () => `t-${++n}`;
const dumbbells: GymProfile = { id: "hotel", createdAt: 0, updatedAt: 0, deletedAt: null, name: "Hotel", location: "home", equipment: [...EQUIPMENT_PRESETS.dumbbells_home] };

const working = (w: Workout) => w.exercises.reduce((a, e) => a + e.sets.filter((s) => s.kind === "working").length, 0);
const done = (w: Workout, at: number): Workout => ({
  ...w,
  status: "completed",
  startedAt: at,
  endedAt: at + 3_600_000,
  exercises: w.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s, reps: s.targetReps ?? s.reps, rir: 2, completedAt: at + 60_000 })) })),
});

describe("fitWorkoutToTime", () => {
  const next = nextSession(base, SAT)!;
  const planned = buildWorkout(base, { programDay: next.day, program: next.program, week: next.week, now: SAT, newId });
  const full = estimateSessionMinutes(planned.exercises);

  it("leaves a session that already fits unchanged", () => {
    const r = fitWorkoutToTime(planned, full + 10);
    expect(r.workout).toEqual(planned);
    expect(r.setsCut).toBe(0);
  });

  for (const minutes of [45, 30]) {
    it(`trims a ${full}-minute session to ${minutes} minutes by role and keeps every main lift`, () => {
      const r = fitWorkoutToTime(planned, minutes);
      expect(r.minutes).toBeLessThanOrEqual(minutes * 1.05 + 0.5);
      const mains = planned.exercises.filter((e) => e.role === "main");
      for (const m of mains) {
        const kept = r.workout.exercises.find((e) => e.id === m.id);
        expect(kept, m.exerciseId).toBeDefined();
        expect(kept!.sets.filter((s) => s.kind === "working").length).toBeGreaterThanOrEqual(2);
      }
      // Accessories go before secondary lifts.
      const secondaryLeft = r.workout.exercises.filter((e) => e.role === "secondary").length;
      const accessoryLeft = r.workout.exercises.filter((e) => e.role === "accessory").length;
      if (secondaryLeft < planned.exercises.filter((e) => e.role === "secondary").length) expect(accessoryLeft).toBe(0);
      // No superset of one.
      const groups = new Map<string, number>();
      for (const e of r.workout.exercises) if (e.supersetGroup) groups.set(e.supersetGroup, (groups.get(e.supersetGroup) ?? 0) + 1);
      for (const [g, c] of groups) expect(c, g).toBeGreaterThanOrEqual(2);
      expect(working(r.workout)).toBe(working(planned) - r.setsCut);
    });
  }

  it("keeps favourites longer than other accessories", () => {
    const acc = planned.exercises.filter((e) => e.role === "accessory");
    if (acc.length === 0) return;
    const fav = acc[0]!.exerciseId;
    const r = fitWorkoutToTime(planned, 30, { favorites: [fav] });
    const plain = fitWorkoutToTime(planned, 30);
    // Where the plain trim lets the accessory go, the favourite trim keeps it (and cuts elsewhere).
    if (!plain.workout.exercises.some((e) => e.exerciseId === fav)) expect(r.workout.exercises.some((e) => e.exerciseId === fav)).toBe(true);
    expect(r.minutes).toBeLessThanOrEqual(30 * 1.05 + 0.5);
  });
});

describe("autoFocus", () => {
  it("is full body at the start of a week with both halves short", () => {
    const monday = startOfIsoWeek(SAT) + 7 * 86_400_000 + 8 * 3_600_000;
    expect(autoFocus(base, monday).focus).toBe("full_body");
  });

  it("after a lower day with swings and carries, picks the upper body (the swings and carries do not tire it)", () => {
    const monday = startOfIsoWeek(SAT) + 7 * 86_400_000 + 7 * 3_600_000;
    const n = (k: number, kg: number, reps: number) => Array.from({ length: k }, () => [kg, reps] as [number, number]);
    const lower = workoutFixture(monday, [
      { id: "back_squat", sets: n(4, 100, 6) },
      { id: "rdl", sets: n(3, 90, 8) },
      { id: "kettlebell_swing", sets: n(2, 24, 10) },
      { id: "farmer_carry", sets: n(2, 32, 40) },
      { id: "calf_raise", sets: n(3, 80, 12) },
    ]);
    const evening = monday + 10 * 3_600_000;
    const r = autoFocus({ ...base, workouts: [...base.workouts, lower] }, evening);
    expect(r.focus).toBe("upper");
    expect(r.reason).toMatch(/Legs are still recovering/);
  });

  it("works around a region that is still fatigued", () => {
    // The day after Friday's full-body session: legs still fatigued, upper body recovering.
    const r = autoFocus(base, SAT);
    expect(r.focus).toBe("upper");
    expect(r.reason).toMatch(/Legs are still recovering/);
    // Sunday evening, two hours after a hard upper-body session: legs have recovered.
    const sun = SAT + 34 * 3_600_000;
    const upperDay = focusDay(base, "upper", { minutes: 75, equipment: ALL_EQUIPMENT, asOf: sun });
    const upper = done(buildWorkout(base, { programDay: upperDay, now: sun - 2 * 3_600_000, newId }), sun - 2 * 3_600_000);
    const after = autoFocus({ ...base, workouts: [...base.workouts, upper] }, sun);
    expect(after.focus).toBe("lower");
    expect(after.reason).toBeTruthy();
  });
});

describe("focusDay", () => {
  const lowerMuscles = ["quads", "hamstrings", "glutes", "calves"];
  const strength = (e: { role?: string | null }) => e.role === "main" || e.role === "secondary" || e.role === "accessory";
  it("builds days that match their focus", () => {
    const at = SAT;
    const check = (focus: ConcreteFocus, ok: (id: string) => boolean) => {
      const d = focusDay(base, focus, { minutes: 60, equipment: ALL_EQUIPMENT, asOf: at });
      const work = d.exercises.filter(strength);
      expect(work.length, focus).toBeGreaterThan(2);
      for (const e of work) expect(ok(e.exerciseId), `${focus}: ${e.exerciseId}`).toBe(true);
      expect(d.exercises.some((e) => e.role === "main"), focus).toBe(true);
    };
    const def = (id: string) => getExercise(id)!;
    check("upper", (id) => !def(id).primaryMuscles.some((m) => lowerMuscles.includes(m)));
    check("lower", (id) => def(id).primaryMuscles.some((m) => lowerMuscles.includes(m)) || def(id).pattern === "core");
    check("push", (id) => def(id).pattern !== "pull" && !def(id).primaryMuscles.includes("back"));
    check("pull", (id) => def(id).pattern !== "push");
  });

  it("uses only the place's equipment and never an avoided exercise", () => {
    const d = focusDay(base, "full_body", { minutes: 45, equipment: dumbbells.equipment, asOf: SAT });
    for (const e of d.exercises) expect(isAvailable(getExercise(e.exerciseId)!, dumbbells.equipment), e.exerciseId).toBe(true);
    const first = d.exercises.find((e) => e.role === "secondary")!.exerciseId;
    const avoiding = { ...base, exerciseSettings: [setting(first, { avoid: true })] };
    const d2 = focusDay(avoiding, "full_body", { minutes: 45, equipment: dumbbells.equipment, asOf: SAT });
    expect(d2.exercises.map((e) => e.exerciseId)).not.toContain(first);
  });

  it("puts a fitting favourite in", () => {
    const withFav = { ...base, exerciseSettings: [setting("hammer_curl", { favorite: true })] };
    const d = focusDay(withFav, "pull", { minutes: 45, equipment: ALL_EQUIPMENT, asOf: SAT });
    expect(d.exercises.map((e) => e.exerciseId)).toContain("hammer_curl");
  });
});

describe("oneOffLengths", () => {
  it("offers only the lengths the engine can fill, shortest always", () => {
    for (const gym of [undefined, dumbbells]) {
      for (const focus of ["push", "pull", "full_body"] as const) {
        const lengths = oneOffLengths(base, { focus, gym, now: SAT, newId });
        expect(lengths[0]!.minutes).toBe(TODAY_MINUTES[0]);
        for (const l of lengths.slice(1)) expect(l.session.minutes, `${focus} ${l.minutes}`).toBeGreaterThanOrEqual(l.minutes - FILL_TOLERANCE_MIN);
      }
    }
    // A dumbbell push day cannot fill 90 minutes: it is not offered.
    expect(oneOffLengths(base, { focus: "push", gym: dumbbells, now: SAT, newId }).map((l) => l.minutes)).not.toContain(90);
  });
});

describe("oneOffSession", () => {
  it("fits the time, has targets from history and belongs to no programme", () => {
    for (const minutes of TODAY_MINUTES.slice(0, 3)) {
      const r = oneOffSession(base, { focus: "upper", minutes, now: SAT, newId });
      expect(r.workout.programId).toBeNull();
      expect(r.workout.name).toBe("Upper body");
      expect(r.minutes, `${minutes}`).toBeLessThanOrEqual(minutes * 1.1);
      const sets = r.workout.exercises.flatMap((e) => e.sets.filter((s) => s.kind === "working"));
      expect(sets.every((s) => s.targetReps != null && s.targetRir != null)).toBe(true);
      // Exercises trained before get targets from their history, not a first guess.
      const known = r.workout.exercises.filter((e) => base.workouts.some((w) => w.exercises.some((x) => x.exerciseId === e.exerciseId)));
      expect(known.length).toBeGreaterThan(0);
      for (const e of known) expect(e.rationaleShort ?? "", e.exerciseId).not.toMatch(/careful first guess/);
    }
  });

  it("is the work asked for: a 30-minute dumbbell upper session opens with upper work, not three primer moves and a skater jump", () => {
    const r = oneOffSession(base, { focus: "upper", minutes: 30, gym: dumbbells, now: SAT, newId });
    const ex = r.workout.exercises.map((e) => ({ e, d: getExercise(e.exerciseId)! }));
    expect(ex.filter(({ e }) => e.role === "primer").length).toBeLessThanOrEqual(1);
    for (const { e, d } of ex) if (e.role === "power") expect(bodyHalf(d), d.id).toBe("upper");
    const work = ex.filter(({ e }) => e.role === "main" || e.role === "secondary" || e.role === "accessory");
    for (const { d } of work) expect(d.primaryMuscles.some((m) => ["quads", "hamstrings", "glutes", "calves"].includes(m)), d.id).toBe(false);
    expect(work.length / ex.length).toBeGreaterThanOrEqual(0.75);
  });

  it("is sized from the minutes, not from a 2-day week's day", () => {
    for (const focus of ["lower", "upper", "full_body"] as const) {
      const d = focusDay(base, focus, { minutes: 45, equipment: ALL_EQUIPMENT, asOf: SAT });
      const work = d.exercises.filter((e) => e.role !== "primer" && e.role !== "power");
      expect(work.length, focus).toBeLessThanOrEqual(exerciseCapFor(45, "mostly", 3, "hypertrophy"));
    }
  });

  it("every focus × minutes × place is a coherent session (main lift, on focus, no triple, at most one primer move up to 35 minutes)", () => {
    const off: Record<string, string[]> = { upper: ["quads", "hamstrings", "glutes", "calves"], push: ["back", "biceps", "quads", "hamstrings", "glutes", "calves"], pull: ["chest", "triceps", "quads", "hamstrings", "glutes", "calves"], lower: ["chest", "back", "shoulders", "biceps", "triceps"], full_body: [] };
    const bodyweight: GymProfile = { ...dumbbells, id: "bw", name: "Bodyweight", equipment: [...EQUIPMENT_PRESETS.bodyweight_only] };
    for (const focus of ["full_body", "upper", "lower", "push", "pull"] as const)
      for (const minutes of TODAY_MINUTES)
        for (const gym of [null, dumbbells, bodyweight]) {
          const r = oneOffSession(base, { focus, minutes, gym, now: SAT, newId });
          const label = `${focus} ${minutes} ${gym?.name ?? "gym"}`;
          const ex = r.workout.exercises.map((e) => ({ e, d: getExercise(e.exerciseId)! }));
          expect(ex.some(({ e }) => e.role === "main"), label).toBe(true);
          expect(r.minutes, label).toBeLessThanOrEqual(minutes * 1.1);
          if (minutes <= 35) expect(ex.filter(({ e }) => e.role === "primer").length, label).toBeLessThanOrEqual(1);
          for (const { e, d } of ex) {
            if (e.role === "main" || e.role === "secondary" || e.role === "accessory") expect(off[focus]!.includes(d.primaryMuscles[0]!), `${label}: ${d.id}`).toBe(false);
            if (e.role === "power") expect(focus === "full_body" || (focus === "lower") === (bodyHalf(d) === "lower"), `${label}: ${d.id}`).toBe(true);
          }
          for (const g of redundantGroups(ex.filter(({ e }) => e.role !== "primer" && e.role !== "power").map(({ d }) => d))) expect(g.length, label).toBeLessThan(3);
        }
  });

  it("Auto says why", () => {
    const r = oneOffSession(base, { focus: "auto", minutes: 45, now: SAT, newId });
    expect(r.reason).toBeTruthy();
  });

  it("swaps to the place's equipment", () => {
    const r = oneOffSession(base, { focus: "full_body", minutes: 30, gym: dumbbells, now: SAT, newId });
    for (const e of r.workout.exercises) expect(isAvailable(getExercise(e.exerciseId)!, dumbbells.equipment), e.exerciseId).toBe(true);
  });

  it("counts toward the week's volume and leaves the plan's next day where it was", () => {
    const before = nextSession(base, SAT)!;
    const r = oneOffSession(base, { focus: "lower", minutes: 45, now: SAT, newId });
    const after: UserData = { ...base, workouts: [...base.workouts, done(r.workout, SAT)] };
    const week0 = weekVolume(base, startOfIsoWeek(SAT), SAT + 2 * 3_600_000);
    const week1 = weekVolume(after, startOfIsoWeek(SAT), SAT + 2 * 3_600_000);
    expect(week1.hardSets).toBeGreaterThan(week0.hardSets);
    expect(nextSession(after, SAT + 2 * 3_600_000)!.day.id).toBe(before.day.id);
  });

  it("follows a deload week", () => {
    const deloadAt = addDays(START, 6 * 7 + 1) + 10 * 3_600_000;
    const long = runSimulation({ profile: profile({ birthYear: 1986, experience: "intermediate", goal: "longevity" }), preferences: preferences({ daysPerWeek: 3, sessionMinutes: 60 }), equipment: ALL_EQUIPMENT, start: START, weeks: 6 });
    const next = nextSession(long.data, deloadAt)!;
    expect(next.isDeload).toBe(true);
    const r = oneOffSession(long.data, { focus: "full_body", minutes: 45, now: deloadAt, newId });
    expect(r.workout.isDeload).toBe(true);
  });
});
