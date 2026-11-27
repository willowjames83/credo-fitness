import { describe, expect, it } from "vitest";
import { DAY, at, cardio, emptyData, mobility, preferences, profile, protein, workout } from "../testing/fixtures";
import {
  calendarActivity,
  favouriteExercise,
  proteinStreakDays,
  sessionsThisWeek,
  totalStats,
  trainingStreakWeeks,
  weeklyTonnage,
  workoutVolumeKg,
} from "./activity";

// Thursday 26 Nov 2026 (ISO week 48 starts Mon 23 Nov).
const ASOF = at(2026, 11, 26, 20);

describe("training streak", () => {
  it("counts consecutive active weeks", () => {
    const data = emptyData({
      workouts: [workout(at(2026, 11, 24), [{ id: "bench_press", sets: [[80, 5]] }]), workout(at(2026, 11, 10), [{ id: "bench_press", sets: [[80, 5]] }])],
      cardioSessions: [cardio(at(2026, 11, 18))],
    });
    expect(trainingStreakWeeks(data, ASOF)).toBe(3);
  });

  it("keeps last week's streak until the current week ends and breaks on a gap", () => {
    const data = emptyData({ workouts: [workout(at(2026, 11, 18), [{ id: "bench_press", sets: [[80, 5]] }])], cardioSessions: [cardio(at(2026, 11, 3))] });
    expect(trainingStreakWeeks(data, ASOF)).toBe(1);
    expect(trainingStreakWeeks(emptyData(), ASOF)).toBe(0);
    // Active workouts and empty sessions do not count.
    const active = workout(at(2026, 11, 24), [{ id: "bench_press", sets: [[80, 5]] }], { status: "active" });
    expect(trainingStreakWeeks(emptyData({ workouts: [active] }), ASOF)).toBe(0);
  });
});

describe("weekly views", () => {
  const w1 = workout(at(2026, 11, 23), [{ id: "bench_press", sets: [[100, 5], [100, 5]] }, { id: "db_curl", sets: [[10, 10]] }]);
  const w2 = workout(at(2026, 11, 17), [{ id: "back_squat", sets: [[100, 5]] }]);
  const data = emptyData({
    workouts: [w1, w2],
    cardioSessions: [cardio(at(2026, 11, 24)), cardio(at(2026, 11, 22))],
    mobilitySessions: [mobility(at(2026, 11, 25))],
  });

  it("counts this week's sessions", () => {
    expect(sessionsThisWeek(data, ASOF)).toEqual({ strength: 1, cardio: 1, mobility: 1, total: 3 });
  });

  it("computes volume with per-side loads doubled", () => {
    expect(workoutVolumeKg(w1)).toBe(1000 + 200);
    const v = weeklyTonnage(data, ASOF, 2);
    expect(v.map((x) => x.volumeKg)).toEqual([500, 1200]);
    expect(v[1]!.sets).toBe(3);
    expect(v[1]!.weekStart).toBe(at(2026, 11, 23, 0));
  });

  it("totals lifetime stats", () => {
    const t = totalStats(data, ASOF);
    expect(t).toMatchObject({ workouts: 2, sets: 4, reps: 25, volumeKg: 1700, cardioSessions: 2, mobilitySessions: 1 });
    expect(t.trainingTimeS).toBe(7200);
    expect(t.cardioTimeS).toBe(2 * 45 * 60);
  });

  it("finds the favourite exercise", () => {
    const ws = [w1, w2, workout(at(2026, 11, 25), [{ id: "back_squat", sets: [[100, 5]] }])];
    expect(favouriteExercise(ws)).toEqual({ exerciseId: "back_squat", sessions: 2 });
    expect(favouriteExercise([])).toBeNull();
  });

  it("builds calendar activity by day", () => {
    const cal = calendarActivity({ ...data, proteinEntries: [protein(at(2026, 11, 23, 9), 40), protein(at(2026, 11, 23, 13), 50)] }, { from: "2026-11-22", to: "2026-11-26" });
    expect(Object.keys(cal)).toEqual(["2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26"]);
    expect(cal["2026-11-23"]).toMatchObject({ strength: 1, volumeKg: 1200, proteinG: 90 });
    expect(cal["2026-11-24"]!.cardio).toBe(1);
    expect(cal["2026-11-24"]!.cardioMinutes).toBe(45);
    expect(cal["2026-11-25"]!.mobility).toBe(1);
    expect(cal["2026-11-26"]).toEqual({ strength: 0, cardio: 0, mobility: 0, volumeKg: 0, cardioMinutes: 0, proteinG: 0 });
  });
});

describe("protein streak", () => {
  // Longevity, 84 kg → 150 g; 90% = 135 g.
  const base = { profile: profile(), preferences: preferences() };

  it("counts consecutive days at ≥ 90% of target", () => {
    const entries = [protein(ASOF - 3 * DAY, 100), protein(ASOF - 2 * DAY, 140), protein(ASOF - DAY, 135), protein(ASOF - 2 * 3600_000, 150)];
    expect(proteinStreakDays(emptyData({ ...base, proteinEntries: entries }), ASOF)).toBe(3);
  });

  it("does not break before today is logged, and is 0 without a target", () => {
    const entries = [protein(ASOF - 2 * DAY, 150), protein(ASOF - DAY, 150)];
    expect(proteinStreakDays(emptyData({ ...base, proteinEntries: entries }), ASOF)).toBe(2);
    expect(proteinStreakDays(emptyData({ proteinEntries: entries }), ASOF)).toBe(0);
  });
});
