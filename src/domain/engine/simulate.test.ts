/**
 * PROGRAMMING.md §4: 24-week simulations of lifters following the engine.
 */
import { describe, expect, it } from "vitest";
import { ALL_EQUIPMENT, EQUIPMENT_PRESETS, getExercise } from "../catalog/exercises";
import { preferences, profile } from "../testing/fixtures";
import type { Workout, WorkoutExercise } from "../types";
import { bestE1rm } from "./e1rm";
import { runSimulation, type SimResult } from "./simulate";
import { stepKg } from "./progression";
import { liftPercentile } from "../scoring/standards";
import { buildWorkout, nextSession } from "./session";

const START = new Date(2026, 0, 5, 7).getTime(); // Monday
const intermediate = profile({ birthYear: 1986, experience: "intermediate", goal: "longevity" });

/** Working load of an exercise entry (first working set; bodyweight adds bodyweight). */
function effLoad(e: WorkoutExercise, w: Workout): number {
  const def = getExercise(e.exerciseId)!;
  const first = e.sets.find((s) => s.kind === "working");
  const kg = first?.massKg ?? 0;
  return def.tracking === "bodyweight_reps" ? kg + w.bodyMassKg : kg;
}

/** Load jumps between consecutive non-deload sessions of the same exercise. */
function jumps(r: SimResult): Array<{ id: string; from: number; to: number; allowed: boolean }> {
  const last = new Map<string, number>();
  const out: Array<{ id: string; from: number; to: number; allowed: boolean }> = [];
  for (const { workout } of r.sessions) {
    if (workout.isDeload) continue;
    for (const e of workout.exercises) {
      const def = getExercise(e.exerciseId)!;
      const kg = effLoad(e, workout);
      // A lift on two plan days with different rep ranges carries a load per day: a jump is measured
      // from that day's last load, or from the latest load on any day when that is heavier (the
      // lifter already handles it).
      const key = `${e.exerciseId}@${workout.programDayId ?? ""}`;
      const prev = Math.max(last.get(key) ?? 0, last.get(e.exerciseId) ?? 0) || undefined;
      if (prev != null && prev > 0 && kg > prev) {
        // Allowed beyond 10%: the smallest increment itself is bigger than 10% (light dumbbells).
        const step = stepKg(def, "kg");
        out.push({ id: e.exerciseId, from: prev, to: kg, allowed: kg <= prev + step + 1e-6 && step / prev > 0.1 });
      }
      if (kg > 0) {
        last.set(key, kg);
        last.set(e.exerciseId, kg);
      }
    }
  }
  return out;
}

const mains = (r: SimResult) => [...new Set(r.program.days.flatMap((d) => d.exercises.filter((e) => e.role === "main").map((e) => e.exerciseId)))];

describe("24 weeks, intermediate, longevity, 3 × 60 min, full gym", () => {
  const r = runSimulation({ profile: intermediate, preferences: preferences({ daysPerWeek: 3, sessionMinutes: 60 }), equipment: ALL_EQUIPMENT, start: START, weeks: 24 });
  const end = r.sessions[r.sessions.length - 1]!.at;

  it("raises the e1RM of every loaded main lift", () => {
    let checked = 0;
    for (const id of mains(r)) {
      const def = getExercise(id)!;
      if (def.tracking !== "weight_reps") continue;
      const early = bestE1rm(r.data.workouts, id, { asOf: START + 14 * 86_400_000 });
      const late = bestE1rm(r.data.workouts, id, { asOf: end, since: end - 28 * 86_400_000 });
      if (!early || !late) continue; // rotated out for this block
      checked++;
      expect(late.e1rmKg, id).toBeGreaterThan(early.e1rmKg * 1.08);
    }
    expect(checked).toBeGreaterThanOrEqual(3);
  });

  it("never jumps a working load more than 10% between sessions", () => {
    for (const j of jumps(r)) expect(j.to <= j.from * 1.1 + 1e-6 || j.allowed, `${j.id} ${j.from} → ${j.to}`).toBe(true);
  });

  it("deloads at weeks 7, 14 and 21 with fewer sets and lighter loads", () => {
    const deloadWeeks = [...new Set(r.sessions.filter((s) => s.workout.isDeload).map((s) => s.week))];
    expect(deloadWeeks).toEqual([7, 14, 21]);
    const sets = (week: number) => r.sessions.filter((s) => s.week === week).reduce((a, s) => a + s.workout.exercises.reduce((b, e) => b + e.sets.filter((x) => x.kind === "working").length, 0), 0);
    for (const w of [7, 14, 21]) expect(sets(w)).toBeLessThan(sets(w - 1) * 0.65);
    const squat = (week: number) => r.sessions.filter((s) => s.week === week).flatMap((s) => s.workout.exercises.filter((e) => getExercise(e.exerciseId)!.tracking === "weight_reps" && e.role === "main")).map((e) => e.recommendedKg ?? 0);
    expect(Math.max(...squat(7))).toBeLessThan(Math.max(...squat(6)));
    for (const s of r.sessions.filter((x) => x.workout.isDeload))
      for (const e of s.workout.exercises) for (const set of e.sets.filter((x) => x.kind === "working")) expect(set.targetRir ?? 0).toBeGreaterThanOrEqual(4);
  });

  it("targets 1–2 reps in reserve on working sets outside deloads and first exposures", () => {
    const later = r.sessions.filter((s) => s.week >= 3 && !s.workout.isDeload);
    for (const s of later)
      for (const e of s.workout.exercises.filter((x) => x.role === "main" || x.role === "secondary" || x.role === "accessory"))
        for (const set of e.sets.filter((x) => x.kind === "working")) expect([1, 2, 3]).toContain(set.targetRir);
  });
});

describe("layoffs", () => {
  it("ramps back after three weeks away", () => {
    const r = runSimulation({ profile: intermediate, preferences: preferences({ daysPerWeek: 3, sessionMinutes: 60 }), equipment: ALL_EQUIPMENT, start: START, weeks: 12, lifter: { layoffWeeks: [5, 6, 7] } });
    const before = r.sessions.filter((s) => s.week === 4);
    const back = r.sessions.filter((s) => s.week === 8);
    const after = r.sessions.filter((s) => s.week === 11);
    const load = (ss: typeof before, id: string) => Math.max(0, ...ss.flatMap((s) => s.workout.exercises.filter((e) => e.exerciseId === id).map((e) => e.recommendedKg ?? 0)));
    const main = mains(r).find((id) => getExercise(id)!.tracking === "weight_reps")!;
    expect(load(back, main)).toBeLessThan(load(before, main) * 0.9);
    expect(load(after, main)).toBeGreaterThan(load(back, main));
    const first = back[0]!.workout.exercises.find((e) => e.exerciseId === main)!;
    expect(first.rationale).toContain("Welcome back");
    expect(back.some((s) => s.workout.isDeload)).toBe(false);
  });
});

describe("stalls", () => {
  it("responds automatically when a lift stops progressing", () => {
    const base = runSimulation({ profile: intermediate, preferences: preferences({ daysPerWeek: 3, sessionMinutes: 60 }), equipment: ALL_EQUIPMENT, start: START, weeks: 1 });
    const bench = base.program.days.flatMap((d) => d.exercises).find((e) => e.exerciseId === "bench_press")!;
    expect(bench).toBeDefined();
    const cap = base.capacity.get("bench_press")! * 1.02;
    const r = runSimulation({ profile: intermediate, preferences: preferences({ daysPerWeek: 3, sessionMinutes: 60 }), equipment: ALL_EQUIPMENT, start: START, weeks: 24, lifter: { ceilings: { bench_press: cap } } });
    const rationales = r.sessions.flatMap((s) => s.workout.exercises.filter((e) => e.exerciseId === "bench_press").map((e) => e.rationale ?? ""));
    expect(rationales.some((t) => /No progress in three hard sessions/.test(t))).toBe(true);
  });
});

describe("equipment-limited lifters progress", () => {
  it("dumbbells only", () => {
    const r = runSimulation({ profile: intermediate, preferences: preferences({ daysPerWeek: 3, sessionMinutes: 45 }), equipment: EQUIPMENT_PRESETS.dumbbells_home, start: START, weeks: 24 });
    const end = r.sessions[r.sessions.length - 1]!.at;
    const loaded = mains(r).filter((id) => getExercise(id)!.tracking === "weight_reps");
    expect(loaded.length).toBeGreaterThan(0);
    let checked = 0;
    for (const id of loaded) {
      const early = bestE1rm(r.data.workouts, id, { asOf: START + 14 * 86_400_000 });
      const late = bestE1rm(r.data.workouts, id, { asOf: end, since: end - 56 * 86_400_000 });
      if (!early || !late) continue;
      checked++;
      expect(late.e1rmKg, id).toBeGreaterThan(early.e1rmKg);
    }
    expect(checked).toBeGreaterThanOrEqual(2);
    for (const j of jumps(r)) expect(j.to <= j.from * 1.1 + 1e-6 || j.allowed, `${j.id} ${j.from} → ${j.to}`).toBe(true);
  });

  it("bodyweight only: reps climb, and at the top with no rung for the level the tempo slows (never an advanced rung for an intermediate)", () => {
    const r = runSimulation({ profile: intermediate, preferences: preferences({ daysPerWeek: 3, sessionMinutes: 45 }), equipment: EQUIPMENT_PRESETS.bodyweight_only, start: START, weeks: 24 });
    const reps = (s: (typeof r.sessions)[number]) =>
      s.workout.exercises.filter((e) => getExercise(e.exerciseId)!.tracking === "bodyweight_reps").reduce((a, e) => a + e.sets.reduce((b, x) => b + (x.kind === "working" ? (x.reps ?? 0) : 0), 0), 0);
    const early = r.sessions.slice(0, 3).reduce((a, s) => a + reps(s), 0);
    const late = r.sessions.slice(-6, -3).reduce((a, s) => a + reps(s), 0);
    expect(late).toBeGreaterThan(early);
    const all = r.sessions.flatMap((s) => s.workout.exercises);
    // Pistols and archer push-ups are earned at the advanced level only.
    expect(all.filter((e) => getExercise(e.exerciseId)!.difficulty === "advanced").map((e) => e.exerciseId)).toEqual([]);
    // The coach's answer at the top: a slower tempo at the same range, not 4 × 21–25.
    expect(all.some((e) => e.role !== "primer" && /slow the lowering/.test(e.rationaleShort ?? ""))).toBe(true);
    for (const e of all) if (getExercise(e.exerciseId)!.tracking === "bodyweight_reps") expect(e.target.repMax, e.exerciseId).toBeLessThanOrEqual(Math.max(20, getExercise(e.exerciseId)!.defaults.repMax));
  });

  it("bodyweight only, beginner: ladders still move up", () => {
    const beginner = profile({ birthYear: 1986, experience: "beginner", goal: "longevity" });
    const r = runSimulation({ profile: beginner, preferences: preferences({ daysPerWeek: 3, sessionMinutes: 45 }), equipment: EQUIPMENT_PRESETS.bodyweight_only, start: START, weeks: 24 });
    const moves = r.sessions.flatMap((s) => s.workout.exercises).filter((e) => /Up a rung/.test(e.rationaleShort ?? ""));
    expect(moves.length).toBeGreaterThan(0);
  });
});

describe("readiness", () => {
  it("run down: at most one set fewer per exercise (3+ sets only, ~25% of the session) and lighter or easier targets", () => {
    const r = runSimulation({ profile: intermediate, preferences: preferences({ daysPerWeek: 3, sessionMinutes: 60 }), equipment: ALL_EQUIPMENT, start: START, weeks: 4 });
    const at = START + 4 * 7 * 86_400_000 + 10 * 3_600_000;
    const next = nextSession(r.data, at)!;
    let n = 0;
    const normal = buildWorkout(r.data, { programDay: next.day, now: at, newId: () => `a${++n}` });
    const low = buildWorkout(r.data, { programDay: next.day, now: at, newId: () => `b${++n}`, readiness: "low" });
    expect(low.readiness).toBe("low");
    normal.exercises.forEach((e, i) => {
      const l = low.exercises[i]!;
      const nw = e.sets.filter((s) => s.kind === "working");
      const lw = l.sets.filter((s) => s.kind === "working");
      expect(lw.length).toBe(nw.length >= 3 ? lw.length : nw.length);
      expect(nw.length - lw.length).toBeLessThanOrEqual(1);
      const easier = (lw[0]!.massKg < nw[0]!.massKg - 1e-6 || (lw[0]!.targetReps ?? 0) < (nw[0]!.targetReps ?? 0)) && (lw[0]!.targetRir ?? 0) >= (nw[0]!.targetRir ?? 0);
      const unloaded = nw[0]!.massKg === 0;
      expect(easier || unloaded || (lw[0]!.targetRir ?? 0) > (nw[0]!.targetRir ?? 0), e.exerciseId).toBe(true);
    });
  });

  it("low readiness three sessions running brings the deload forward", () => {
    const r = runSimulation({ profile: intermediate, preferences: preferences({ daysPerWeek: 3, sessionMinutes: 60 }), equipment: ALL_EQUIPMENT, start: START, weeks: 5, lifter: { readiness: (week) => (week === 3 ? "low" : "normal") } });
    const deloadWeeks = [...new Set(r.sessions.filter((s) => s.workout.isDeload).map((s) => s.week))];
    expect(deloadWeeks).toEqual([4]);
  });
});

describe("finding the weight (§3.6a): real lifters, not ones the first guess happens to fit", () => {
  const LIFTS = ["back_squat", "bench_press", "trap_bar_deadlift"] as const;
  const BODY = { male: 81.6, female: 77 } as const;
  /** The 1RM (kg) at a percentile of the app's own standards. */
  const oneRm = (lift: (typeof LIFTS)[number], sex: "male" | "female", pct: number) => {
    let kg = 10;
    while (liftPercentile(lift, kg, BODY[sex], sex, 41) < pct) kg += 0.25;
    return kg;
  };
  /** Load ÷ the load that fits the set's own target, for every working set of each session of a lift. */
  const fit = (sex: "male" | "female", pct: number) => {
    const strength = Object.fromEntries(LIFTS.map((l) => [l, oneRm(l, sex, pct)]));
    const day = "2026-01-04";
    const r = runSimulation({
      profile: profile({ birthYear: 1985, experience: "intermediate", goal: "longevity", sex }),
      preferences: preferences({ daysPerWeek: 3, sessionMinutes: 60 }),
      equipment: ALL_EQUIPMENT,
      start: START,
      weeks: 3,
      lifter: { gainPerWeek: 0, strength },
      base: { bodyMetrics: [{ id: "bw", createdAt: START, updatedAt: START, day, kind: "weight_kg", value: BODY[sex], source: "manual" }] as never },
    });
    return LIFTS.map((lift) => {
      const sessions = r.sessions
        .flatMap((s) => s.workout.exercises.filter((e) => e.exerciseId === lift))
        .map((e) => e.sets.filter((s) => s.kind === "working").map((s) => s.massKg / (strength[lift]! / (1 + (s.targetReps! + s.targetRir!) / 30))));
      return { lift, sessions };
    }).filter((l) => l.sessions.length >= 2);
  };

  for (const sex of ["male", "female"] as const) {
    it(`${sex}, average: right within the first session`, () => {
      const lifts = fit(sex, 50);
      expect(lifts.length).toBeGreaterThan(1);
      for (const { lift, sessions } of lifts) {
        expect(sessions[0]!.at(-1)!, lift).toBeGreaterThanOrEqual(0.92);
        expect(Math.max(...sessions.flat()), lift).toBeLessThanOrEqual(1.06);
      }
    });
    it(`${sex}, strong (75th and 90th percentile): right by the second session`, () => {
      for (const pct of [75, 90]) {
        for (const { lift, sessions } of fit(sex, pct)) {
          expect(sessions[0]![0]!, lift).toBeLessThan(0.75); // the first guess alone is far off
          expect(sessions[1]!.at(-1)!, `${pct} ${lift}`).toBeGreaterThanOrEqual(0.92);
          expect(Math.max(...sessions.flat()), `${pct} ${lift}`).toBeLessThanOrEqual(1.06);
        }
      }
    });
    it(`${sex}, 25th percentile: too heavy a guess comes down after one set and stays down`, () => {
      for (const { lift, sessions } of fit(sex, 25)) {
        expect(sessions[0]![0]!, lift).toBeGreaterThan(1.05);
        expect(Math.max(...sessions[0]!.slice(1), ...sessions.slice(1).flat()), lift).toBeLessThanOrEqual(1.06);
        expect(sessions[1]!.at(-1)!, lift).toBeGreaterThanOrEqual(0.9);
      }
    });
  }
});
