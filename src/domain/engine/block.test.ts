import { describe, expect, it } from "vitest";
import { getExercise } from "../catalog/exercises";
import { DAY, emptyData, profile, preferences, uid } from "../testing/fixtures";
import type { Program, UserData, Workout } from "../types";
import { addDays } from "../units";
import {
  LIGHT_WEEK_FRACTION,
  LOW_VOLUME_FRACTION,
  RIR_TARGET,
  blockPosition,
  deloadSets,
  deloadStatus,
  layoffState,
  positionFromWeek,
  targetRirForSet,
} from "./block";
import { weeklyVolume } from "./volume";

const START = new Date(2026, 0, 5, 7).getTime(); // Monday

/** A 3-day plan with 10 hard sets a day (30 a week). */
const program: Program = {
  id: "p",
  createdAt: START,
  updatedAt: START,
  name: "Test",
  summary: "Test",
  source: "custom",
  goal: "longevity",
  difficulty: "intermediate",
  daysPerWeek: 3,
  progression: "double",
  blockWeeks: 6,
  days: ["a", "b", "c"].map((d) => ({
    id: d,
    label: d,
    focus: ["chest"],
    exercises: [
      { exerciseId: "bench_press", sets: 4, repMin: 6, repMax: 8, restS: 120, role: "main" as const },
      { exerciseId: "back_squat", sets: 3, repMin: 6, repMax: 8, restS: 120, role: "main" as const },
      { exerciseId: "cable_row", sets: 3, repMin: 8, repMax: 12, restS: 90, role: "secondary" as const },
    ],
  })),
};

/** One logged session with `sets` hard working sets (bench at 2 RIR). */
function session(at: number, sets: number, over: Partial<Workout> = {}): Workout {
  return {
    id: uid("w"),
    createdAt: at,
    updatedAt: at,
    status: "completed",
    kind: "strength",
    name: "S",
    startedAt: at,
    endedAt: at + 3_600_000,
    programId: "p",
    bodyMassKg: 84,
    warmupDone: false,
    exercises: [
      {
        id: uid("we"),
        exerciseId: "bench_press",
        target: { sets, repMin: 6, repMax: 8, restS: 120 },
        sets: Array.from({ length: sets }, (_, i) => ({ id: uid("s"), kind: "working" as const, massKg: 80, reps: 8, rir: 2, targetReps: 8, completedAt: at + i * 60_000 })),
        rir: 2,
      },
    ],
    ...over,
  };
}

/** Weeks of training: `fraction[w]` of the 30 planned hard sets, three sessions a week. */
function history(fractions: number[], deloadWeeks: number[] = []): UserData {
  const workouts: Workout[] = [];
  fractions.forEach((f, w) => {
    const total = Math.round(30 * f);
    [0, 2, 4].forEach((dow, k) => {
      const perSession = Math.floor(total / 3) + (k < total % 3 ? 1 : 0);
      if (perSession <= 0) return;
      workouts.push(session(addDays(START, w * 7 + dow) + 10 * 3_600_000, perSession, { isDeload: deloadWeeks.includes(w + 1), programWeek: w + 1 }));
    });
  });
  return emptyData({
    profile: profile(),
    preferences: preferences(),
    programs: [program],
    programState: { id: "me", createdAt: START, updatedAt: START, activeProgramId: "p", startedAt: START, week: fractions.length + 1, nextDayIndex: 0 },
    workouts,
  });
}

const mondayOf = (week: number) => addDays(START, (week - 1) * 7) + 9 * 3_600_000;

describe("block position", () => {
  it("positional fallback: six training weeks then a deload", () => {
    expect([1, 6, 7, 8, 14].map((w) => positionFromWeek(w, 6).weekInBlock)).toEqual([1, 6, 7, 1, 7]);
    expect(positionFromWeek(7, 6).isDeloadWeek).toBe(true);
    expect(blockPosition(7, 6)).toMatchObject({ weekInBlock: "deload", isDeload: true, blockNumber: 1 });
    expect(blockPosition(3, 6)).toMatchObject({ weekInBlock: 3, weeksUntilDeload: 4 });
  });

  it("plan has 30 hard sets a week", () => {
    expect(weeklyVolume(program).hardSets).toBe(30);
  });
});

describe("deload status from the logged calendar", () => {
  it("full adherence deloads after six training weeks", () => {
    const st = deloadStatus(history([1, 1, 1, 1, 1, 1]), program, mondayOf(7));
    expect(st).toMatchObject({ isDeload: true, reason: "scheduled", weekInBlock: "deload", weeksUntilDeload: 0 });
    const mid = deloadStatus(history([1, 1, 1]), program, mondayOf(4));
    expect(mid).toMatchObject({ isDeload: false, weekInBlock: 4, weeksUntilDeload: 3 });
    expect(mid.detail).toContain("Next deload in 3 weeks");
    // After the deload week the count restarts; the next deload is week 14.
    const after = deloadStatus(history([1, 1, 1, 1, 1, 1, 0.5], [7]), program, mondayOf(8));
    expect(after).toMatchObject({ isDeload: false, weekInBlock: 1, blockNumber: 2 });
    expect(deloadStatus(history([1, 1, 1, 1, 1, 1, 0.5, 1, 1, 1, 1, 1, 1], [7]), program, mondayOf(14)).isDeload).toBe(true);
  });

  it("a light week resets the clock: the deload falls six training weeks after it", () => {
    const data = history([1, 1, 1, 0.5, 1, 1, 1, 1, 1, 1]);
    expect(deloadStatus(data, program, mondayOf(7)).isDeload).toBe(false);
    const st = deloadStatus(history([1, 1, 1, 0.5, 1, 1]), program, mondayOf(7));
    expect(st.detail).toMatch(/light week \(50% of planned sets\)/);
    expect(deloadStatus(data, program, mondayOf(11)).isDeload).toBe(true);
  });

  it("boundary: exactly 60% is a light week, just above is not", () => {
    expect(LIGHT_WEEK_FRACTION).toBe(0.6);
    // 0.6 × 30 = 18 sets (6 a session) → light.
    expect(deloadStatus(history([1, 1, 1, 0.6, 1, 1]), program, mondayOf(7)).isDeload).toBe(false);
    // 7 a session = 21 sets = 70% → a training week → the deload stays at week 7.
    expect(deloadStatus(history([1, 1, 1, 0.7, 1, 1]), program, mondayOf(7)).isDeload).toBe(true);
  });

  it("three low-volume weeks before the scheduled deload cut it and restart the count", () => {
    expect(LOW_VOLUME_FRACTION).toBe(0.7);
    const data = history([1, 1, 1, 0.7, 0.7, 0.7]); // exactly 70%: 21 of 30 sets a week
    const low = history([1, 1, 1, 0.65, 0.65, 0.65]); // ~65%: 20 of 30 sets a week
    const st = deloadStatus(low, program, mondayOf(7));
    expect(st).toMatchObject({ isDeload: false, skipped: "low_volume", weekInBlock: 1, weeksUntilDeload: 6 });
    expect(st.detail).toMatch(/averaged 6[57]% of planned volume/);
    // At exactly 70% (21 sets a week) the deload stays.
    expect(deloadStatus(data, program, mondayOf(7)).isDeload).toBe(true);
    // At 75%+ (23 a week) it stays too.
    expect(deloadStatus(history([1, 1, 1, 0.77, 0.77, 0.77]), program, mondayOf(7)).isDeload).toBe(true);
    // The count restarts: six more training weeks, then deload.
    const later = history([1, 1, 1, 0.65, 0.65, 0.65, 1, 1, 1, 1, 1, 1]);
    expect(deloadStatus(later, program, mondayOf(13)).isDeload).toBe(true);
    expect(deloadStatus(later, program, mondayOf(12)).isDeload).toBe(false);
  });

  it("a week with no training is layoff territory and resets the clock", () => {
    const data = history([1, 1, 1, 1, 0, 1, 1]);
    expect(deloadStatus(data, program, mondayOf(7)).isDeload).toBe(false);
  });

  it("brings the deload forward after low readiness three sessions running", () => {
    const data = history([1, 1]);
    data.workouts.slice(-3).forEach((w) => (w.readiness = "low"));
    const st = deloadStatus(data, program, mondayOf(3));
    expect(st).toMatchObject({ isDeload: true, reason: "readiness" });
  });

  it("brings the deload forward when two main lifts regress with missed targets", () => {
    const data = history([1, 1]);
    const t1 = addDays(START, 14) + 10 * 3_600_000;
    const t2 = t1 + 2 * DAY;
    const lifts = (kg: number, reps: number, at: number) =>
      session(at, 3, {
        exercises: ["bench_press", "back_squat"].map((id) => ({
          id: uid("we"),
          exerciseId: id,
          target: { sets: 3, repMin: 6, repMax: 8, restS: 120 },
          sets: [0, 1, 2].map((i) => ({ id: uid("s"), kind: "working" as const, massKg: kg, reps, rir: 0, targetReps: 8, completedAt: at + i * 60_000 })),
          rir: 0,
        })),
      });
    data.workouts.push(lifts(100, 8, t1), lifts(100, 5, t2));
    const st = deloadStatus(data, program, t2 + DAY);
    expect(st).toMatchObject({ isDeload: true, reason: "regression" });
    void getExercise;
  });
});

describe("layoffs", () => {
  it("classifies gaps into three tiers and tracks the first week back", () => {
    const ws = [session(START, 3)];
    expect(layoffState(ws, START + 5 * DAY).tier).toBe("none");
    expect(layoffState(ws, START + 12 * DAY)).toMatchObject({ tier: "short", loadCut: 0.1, firstWeek: true });
    expect(layoffState(ws, START + 25 * DAY)).toMatchObject({ tier: "medium", loadCut: 0.2, repeatWeekOne: true });
    expect(layoffState(ws, START + 50 * DAY)).toMatchObject({ tier: "long", loadCut: 0.3, restartBlock: true });
    const back = [...ws, session(START + 25 * DAY, 3)];
    expect(layoffState(back, START + 26 * DAY)).toMatchObject({ tier: "medium", sessionsSince: 1, firstWeek: true });
    const settled = [...back, session(START + 27 * DAY, 3), session(START + 29 * DAY, 3)];
    expect(layoffState(settled, START + 30 * DAY).tier).toBe("none");
  });
});

describe("effort targets (owner rule: 1–2 reps in reserve)", () => {
  const bench = getExercise("bench_press")!;
  const squat = getExercise("back_squat")!;
  it("compounds 2, accessories 1, never to failure", () => {
    expect(targetRirForSet(0, 3, { role: "main", def: bench })).toBe(2);
    expect(targetRirForSet(0, 3, { role: "accessory" })).toBe(1);
    expect(targetRirForSet(0, 3, { role: "primer" })).toBe(RIR_TARGET.primer);
    expect(targetRirForSet(0, 3, { role: "power" })).toBe(3);
    expect(targetRirForSet(0, 3, { role: "carry" })).toBe(2);
  });

  it("the final training week may take the last compound set to 1, not for 60+ spine-loaded lifts", () => {
    const pos = positionFromWeek(6, 6);
    expect(targetRirForSet(2, 3, { role: "main", def: bench, position: pos, experience: "intermediate" })).toBe(1);
    expect(targetRirForSet(1, 3, { role: "main", def: bench, position: pos, experience: "intermediate" })).toBe(2);
    expect(targetRirForSet(2, 3, { role: "main", def: squat, position: pos, experience: "intermediate", age: 64 })).toBe(2);
  });

  it("easier for first exposures, layoff returns, deloads and run-down days", () => {
    expect(targetRirForSet(0, 3, { role: "main", def: bench, firstExposure: true })).toBe(3);
    expect(targetRirForSet(0, 3, { role: "accessory", layoffReturn: true })).toBe(3);
    expect(targetRirForSet(0, 3, { role: "accessory", deload: true })).toBe(4);
    expect(targetRirForSet(0, 3, { role: "main", def: bench, lowReadiness: true })).toBe(3);
  });

  it("deloads halve the sets", () => {
    expect([1, 2, 3, 4, 5].map(deloadSets)).toEqual([1, 1, 2, 2, 3]);
  });
});
