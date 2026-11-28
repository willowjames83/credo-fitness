import { describe, expect, it } from "vitest";
import { getExercise } from "../catalog/exercises";
import { advanceProgramState, buildWorkout, nextSession } from "../engine/session";
import { generateProgram } from "../engine/generator";
import { computeScores } from "../scoring/credo";
import { DAY, HOUR, at, cardio, emptyData, gym, mobility, preferences, profile, protein, uid, workout } from "../testing/fixtures";
import type { UserData, Workout } from "../types";
import { addDays } from "../units";
import { scoreHistory, scoreMemo, weekOverWeekDelta } from "./history";

/** Log every prescribed set at the recommended load, hitting the top of the range at 2 RIR. */
function complete(w: Workout, end: number): Workout {
  let t = w.startedAt;
  return {
    ...w,
    status: "completed",
    endedAt: end,
    warmupDone: true,
    exercises: w.exercises.map((e) => {
      const def = getExercise(e.exerciseId)!;
      return {
        ...e,
        rir: 2,
        sets: e.sets.map((s) => {
          t += 2 * 60_000;
          if (def.tracking === "duration") return { ...s, durationS: e.target.repMax, completedAt: t };
          if (def.tracking === "carry") return { ...s, distanceM: e.target.repMax, completedAt: t };
          return { ...s, reps: s.kind === "warmup" ? s.reps : e.target.repMax, completedAt: t };
        }),
      };
    }),
  };
}

/** Eight weeks of a consistent 40-year-old: 3 strength days, 3 zone 2 rides, 2 mobility sessions, daily protein. */
function simulate(weeks: number): { data: UserData; start: number; end: number } {
  const start = at(2026, 9, 7, 7); // Monday
  const p = profile();
  const prefs = preferences({ daysPerWeek: 3, sessionMinutes: 60 });
  const program = generateProgram(p, prefs, gym(["barbell", "dumbbell", "bench", "rack", "pull_up_bar", "cable", "trap_bar"]).equipment, { now: start, id: "plan" });
  let data = emptyData({
    profile: { ...p, createdAt: start, updatedAt: start },
    preferences: prefs,
    gymProfiles: [gym(["barbell", "dumbbell", "bench", "rack", "pull_up_bar", "cable", "trap_bar"])],
    programs: [program],
    programState: { id: "me", createdAt: start, updatedAt: start, activeProgramId: "plan", startedAt: start, week: 1, nextDayIndex: 0 },
  });
  for (let wk = 0; wk < weeks; wk++) {
    for (const dow of [0, 2, 4]) {
      const t = addDays(start, wk * 7 + dow) + 11 * HOUR;
      const next = nextSession(data, t)!;
      const w = complete(buildWorkout(data, { programDay: next.day, now: t, newId: () => uid("sim") }), t + HOUR);
      data = { ...data, workouts: [...data.workouts, w], programState: advanceProgramState(data.programState!, program, t + HOUR) };
    }
    for (const dow of [1, 3, 5]) {
      data.cardioSessions.push(cardio(addDays(start, wk * 7 + dow) + 10 * HOUR, { type: "cycle", durationS: 50 * 60, zoneSeconds: [300, 2700, 0, 0, 0] }));
    }
    for (const dow of [1, 5]) data.mobilitySessions.push(mobility(addDays(start, wk * 7 + dow) + 19 * HOUR));
    for (let d = 0; d < 7; d++) data.proteinEntries.push(protein(addDays(start, wk * 7 + d) + 13 * HOUR, 150));
  }
  // Sunday 23:00 of the last week.
  return { data, start, end: addDays(start, weeks * 7) - 8 * HOUR };
}

describe("simulated 8-week user", () => {
  const { data, start, end } = simulate(8);
  const history = scoreHistory(data, { weeks: 10, asOf: end });

  it("trains every planned session and progresses loads", () => {
    expect(data.workouts).toHaveLength(24);
    expect(data.programState!.week).toBe(9);
    // Every plan deloads after six training weeks (owner rule): week 7 is lighter.
    const week7 = data.workouts.filter((w) => w.programWeek === 7);
    const week6 = data.workouts.filter((w) => w.programWeek === 6);
    expect(week7.every((w) => w.name.includes("Deload") && w.isDeload)).toBe(true);
    expect(data.workouts.filter((w) => w.isDeload)).toHaveLength(3);
    const sets = (ws: Workout[]) => ws.flatMap((w) => w.exercises.map((e) => e.target.sets)).reduce((a, b) => a + b, 0);
    expect(sets(week7)).toBeLessThan(sets(week6));
    // Bench loads climb outside the deload (per program day: heavy and volume days differ).
    const benchByDay = new Map<string, number[]>();
    // Weeks 1–6: before the deload (the new block then restarts just above the old start).
    for (const w of data.workouts.filter((x) => (x.programWeek ?? 0) <= 6)) {
      for (const e of w.exercises.filter((x) => x.exerciseId === "bench_press")) {
        benchByDay.set(w.programDayId!, [...(benchByDay.get(w.programDayId!) ?? []), e.recommendedKg!]);
      }
    }
    const benchLoads = data.workouts.flatMap((w) => w.exercises.filter((e) => e.exerciseId === "bench_press").map((e) => e.recommendedKg!));
    expect(benchLoads.length).toBeGreaterThanOrEqual(4);
    for (const loads of benchByDay.values()) {
      for (let i = 1; i < loads.length; i++) expect(loads[i]!).toBeGreaterThanOrEqual(loads[i - 1]!);
      expect(loads[loads.length - 1]!).toBeGreaterThan(loads[0]!);
    }
    // Starting loads are conservative: the first bench is well under bodyweight.
    expect(benchLoads[0]!).toBeLessThan(0.75 * 84);
  });

  it("has unscored weeks before the user started", () => {
    expect(history[0]!.credo).toBeNull();
    expect(history[1]!.credo).toBeNull();
    expect(history[0]!.weekStart).toBeLessThan(start);
  });

  it("produces scores in 0–100 that rise and settle", () => {
    const active = history.slice(2);
    for (const pt of active) {
      for (const v of [pt.credo, pt.strength, pt.cardio, pt.stability, pt.nutrition]) {
        expect(v).not.toBeNull();
        expect(v!).toBeGreaterThanOrEqual(0);
        expect(v!).toBeLessThanOrEqual(100);
      }
    }
    // Strength never falls while every session progresses.
    for (let i = 1; i < active.length; i++) expect(active[i]!.strength!).toBeGreaterThanOrEqual(active[i - 1]!.strength!);
    // Cardio consistency builds over the first four weeks.
    for (let i = 1; i < 4; i++) expect(active[i]!.cardio!).toBeGreaterThanOrEqual(active[i - 1]!.cardio!);
    expect(active[active.length - 1]!.cardio!).toBeGreaterThanOrEqual(85);
    expect(active[active.length - 1]!.nutrition!).toBe(100);
    expect(active[active.length - 1]!.stability!).toBeGreaterThanOrEqual(80);
    expect(active[active.length - 1]!.credo!).toBeGreaterThan(active[0]!.credo!);
    expect(active[active.length - 1]!.credo!).toBeGreaterThan(55);
  });

  it("reports week-over-week deltas", () => {
    const d = weekOverWeekDelta(data, end);
    expect(d.strength).not.toBeNull();
    expect(d.strength!).toBeGreaterThanOrEqual(0);
    expect(d.nutrition).toBe(0);
    expect(weekOverWeekDelta(data, start + DAY).credo).toBeNull();
  });

  it("matches computeScores at each point", () => {
    const last = history[history.length - 1]!;
    expect(last.asOf).toBe(end);
    expect(last.credo).toBe(computeScores(data, end).credo);
  });
});

describe("scoreHistory performance", () => {
  it("handles 52 weeks over a few hundred workouts quickly", () => {
    const start = at(2024, 12, 2, 18);
    const workouts: Workout[] = [];
    for (let i = 0; i < 330; i++) {
      const kg = 60 + i * 0.1;
      workouts.push(
        workout(addDays(start, Math.floor(i * 2.3)), [
          { id: "bench_press", sets: [[kg, 5], [kg, 5], [kg, 5]], rir: 2 },
          { id: "back_squat", sets: [[kg * 1.3, 5], [kg * 1.3, 5], [kg * 1.3, 5]], rir: 2 },
          { id: "barbell_row", sets: [[kg, 8], [kg, 8]], rir: 2 },
          { id: "plank", sets: [{ durationS: 60 }] },
          { id: "farmer_carry", sets: [{ kg: 30, distanceM: 40 }] },
        ]),
      );
    }
    const data = emptyData({ profile: profile(), preferences: preferences(), workouts, cardioSessions: workouts.map((w) => cardio(w.startedAt + DAY)) });
    const t0 = performance.now();
    const h = scoreHistory(data, { weeks: 52, asOf: addDays(start, 760) });
    const ms = performance.now() - t0;
    expect(h).toHaveLength(52);
    expect(h.every((p) => p.strength != null)).toBe(true);
    expect(ms).toBeLessThan(3000);
  });
});

describe("scoreMemo", () => {
  const { data, end } = simulate(3);
  it("gives scoreHistory the same points while scoring each moment once", () => {
    const memo = scoreMemo(data);
    let calls = 0;
    const counted = (t: number) => {
      calls++;
      return memo.at(t);
    };
    const a = scoreHistory(data, { weeks: 4, asOf: end, scoresAt: counted });
    expect(a).toEqual(scoreHistory(data, { weeks: 4, asOf: end }));
    // A longer range reuses the weeks already scored: same values, same objects.
    const b = scoreHistory(data, { weeks: 6, asOf: end, scoresAt: memo.at });
    expect(b.slice(2)).toEqual(a);
    expect(memo.at(a[0]!.asOf)).toBe(memo.at(a[0]!.asOf));
    expect(calls).toBe(4);
  });
});
