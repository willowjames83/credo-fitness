import { describe, expect, it } from "vitest";
import { at, DAY, emptyData, HOUR, workout } from "../testing/fixtures";
import { sessionsThisWeek, trainingStreakWeeks } from "../selectors/activity";
import { weekVolume } from "../selectors/volume";
import { startOfIsoWeek } from "../units";
import { isLoggedAfter, moveSessionTo, windowProblem, MINUTE } from "./past";
import { personalRecords } from "./prs";

// A Wednesday evening.
const NOW = at(2026, 3, 11, 20);

describe("windowProblem", () => {
  it("accepts a past session of sensible length and says what is wrong otherwise", () => {
    expect(windowProblem({ startedAt: NOW - DAY, durationMin: 60 }, NOW)).toBeNull();
    expect(windowProblem({ startedAt: NOW - 30 * MINUTE, durationMin: 60 }, NOW)).toBe("future");
    expect(windowProblem({ startedAt: NOW + DAY, durationMin: 45 }, NOW)).toBe("future");
    expect(windowProblem({ startedAt: NOW - DAY, durationMin: 2 }, NOW)).toBe("too_short");
    expect(windowProblem({ startedAt: NOW - DAY, durationMin: 400 }, NOW)).toBe("too_long");
    expect(windowProblem({ startedAt: NOW - 400 * DAY, durationMin: 60 }, NOW)).toBe("too_old");
    expect(windowProblem({ startedAt: NOW - DAY, durationMin: Number.NaN }, NOW)).toBe("too_short");
  });
});

describe("moveSessionTo", () => {
  it("moves the start, the end and every set into the window, in order", () => {
    // A live session finished now: sets checked off through the last 50 minutes.
    const live = workout(NOW - HOUR, [{ id: "bench_press", sets: [[60, 8], [60, 8], [60, 8]] }], { endedAt: NOW });
    live.exercises[0]!.sets = live.exercises[0]!.sets.map((s, i) => ({ ...s, completedAt: NOW - HOUR + (10 + i * 20) * MINUTE }));
    const yesterday = NOW - DAY - 2 * HOUR;
    const moved = moveSessionTo(live, { startedAt: yesterday, durationMin: 60 }, NOW);
    expect(moved.startedAt).toBe(yesterday);
    expect(moved.endedAt).toBe(yesterday + HOUR);
    expect(moved.updatedAt).toBe(NOW);
    const times = moved.exercises[0]!.sets.map((s) => s.completedAt!);
    expect(times).toEqual([yesterday + 10 * MINUTE, yesterday + 30 * MINUTE, yesterday + 50 * MINUTE]);
  });

  it("spreads sets typed in at once through the window, and leaves unchecked sets alone", () => {
    const created = NOW;
    const w = workout(NOW - DAY, [{ id: "bench_press", sets: [[60, 8], [60, 8]] }, { id: "back_squat", sets: [[100, 5]] }], { createdAt: created, endedAt: NOW });
    w.exercises[0]!.sets = w.exercises[0]!.sets.map((s) => ({ ...s, completedAt: NOW - 20_000 }));
    w.exercises[1]!.sets = [{ ...w.exercises[1]!.sets[0]!, completedAt: NOW - 10_000 }, { ...w.exercises[1]!.sets[0]!, id: "open", completedAt: null }];
    expect(isLoggedAfter(w)).toBe(true);
    const moved = moveSessionTo(w, { startedAt: NOW - DAY, durationMin: 40 }, NOW);
    const all = moved.exercises.flatMap((e) => e.sets);
    const done = all.filter((s) => s.completedAt != null).map((s) => s.completedAt!);
    expect(done).toEqual([...done].sort((a, b) => a - b));
    expect(new Set(done).size).toBe(3);
    for (const t of done) {
      expect(t).toBeGreaterThan(NOW - DAY);
      expect(t).toBeLessThan(NOW - DAY + 40 * MINUTE);
    }
    expect(all.find((s) => s.id === "open")!.completedAt).toBeNull();
  });

  it("knows a live workout from one started after the fact", () => {
    expect(isLoggedAfter({ startedAt: NOW, createdAt: NOW })).toBe(false);
    expect(isLoggedAfter({ startedAt: NOW - 2 * MINUTE, createdAt: NOW })).toBe(false);
    expect(isLoggedAfter({ startedAt: NOW - DAY, createdAt: NOW })).toBe(true);
  });
});

describe("derived numbers follow a moved session", () => {
  it("weekly volume, sessions this week, streaks and records go by the new date", () => {
    const thisWeek = startOfIsoWeek(NOW);
    const lastWeek = thisWeek - 7 * DAY;
    const old = workout(lastWeek - 7 * DAY + 10 * HOUR, [{ id: "bench_press", sets: [[80, 5, 2]] }]);
    // Logged today, but done last Friday; heavier than ever.
    const today = workout(NOW - 2 * HOUR, [{ id: "bench_press", sets: [[85, 5, 2], [85, 5, 2]] }], { createdAt: NOW, endedAt: NOW - HOUR });
    const later = workout(thisWeek + 10 * HOUR, [{ id: "bench_press", sets: [[82.5, 5, 2]] }]);
    const before = emptyData({ workouts: [old, today, later] });
    expect(sessionsThisWeek(before, NOW).strength).toBe(2);
    expect(weekVolume(before, lastWeek, thisWeek - 1).hardSets).toBe(0);

    const friday = lastWeek + 4 * DAY + 18 * HOUR;
    const moved = moveSessionTo(today, { startedAt: friday, durationMin: 50 }, NOW);
    const after = emptyData({ workouts: [old, moved, later] });
    expect(sessionsThisWeek(after, NOW).strength).toBe(1);
    expect(weekVolume(after, lastWeek, thisWeek - 1).hardSets).toBe(2);
    expect(weekVolume(after, thisWeek, NOW).hardSets).toBe(1);
    // Three weeks in a row with a session: the streak counts the moved week.
    expect(trainingStreakWeeks(after, NOW)).toBe(3);
    // The record belongs to Friday's session; Monday's lighter one no longer beats anything.
    const records = personalRecords(after.workouts, { asOf: NOW });
    expect(records.map((r) => r.workoutId)).toEqual([moved.id]);
    expect(records[0]!.achievedAt).toBeGreaterThanOrEqual(friday);
    expect(records[0]!.achievedAt).toBeLessThanOrEqual(friday + 50 * MINUTE);
  });
});
