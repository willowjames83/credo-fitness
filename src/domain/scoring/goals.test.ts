import { describe, expect, it } from "vitest";
import { at, cardio, emptyData, mobility, preferences, profile, protein, workout } from "../testing/fixtures";
import type { BodyMetric, BodyMetricKind, Program } from "../types";
import { dayKey } from "../units";
import { sleepNightScore, sleepScore } from "./daily";
import { categoryGoal, categoryGoals, strengthSessionsTarget } from "./goals";
import { stabilityScore } from "./stability";

const NOW = at(2026, 3, 5, 20); // Thursday; the week began Monday 2 March
let n = 0;
const metric = (kind: BodyMetricKind, when: number, value: number): BodyMetric => ({ id: `g${n++}`, createdAt: 0, updatedAt: n, day: dayKey(when), kind, value, source: "manual" });
const program: Program = {
  id: "p", createdAt: 0, updatedAt: 0, name: "P", summary: "P", source: "custom", goal: "build_muscle", difficulty: "intermediate", daysPerWeek: 4, progression: "double", blockWeeks: 6,
  days: [{ id: "a", label: "A", focus: ["chest"], exercises: [{ exerciseId: "bench_press", sets: 3, repMin: 8, repMax: 12, restS: 90 }] }],
};
const lift = (when: number) => workout(when, [{ id: "bench_press", sets: [[80, 8]] }]);
const base = (over: Parameters<typeof emptyData>[0] = {}) => emptyData({ profile: profile(), preferences: preferences(), ...over });

describe("strength: sessions a week", () => {
  it("follows the active plan until the person sets their own number", () => {
    const planned = { programs: [program], programState: { id: "me", createdAt: 0, updatedAt: 0, activeProgramId: "p", startedAt: 0, week: 1, nextDayIndex: 0 } };
    expect(strengthSessionsTarget(base(planned))).toBe(4);
    expect(strengthSessionsTarget(base({ ...planned, preferences: preferences({ strengthDaysTarget: 5 }) }))).toBe(5);
    expect(strengthSessionsTarget(base({ preferences: preferences({ daysPerWeek: 2 }) }))).toBe(2);
  });

  it("counts this week's finished sessions against it", () => {
    const data = base({ preferences: preferences({ strengthDaysTarget: 3 }), workouts: [lift(at(2026, 3, 2, 9)), lift(at(2026, 3, 4, 9)), lift(at(2026, 2, 27, 9))] });
    const g = categoryGoal(data, NOW, "strength");
    expect(g).toMatchObject({ target: 3, label: "3 sessions a week", progress: "2 of 3 this week", value: 2, met: false, period: "week", limit: false });
    expect(g.fraction).toBeCloseTo(2 / 3, 9);
    expect(categoryGoal({ ...data, workouts: [...data.workouts, lift(at(2026, 3, 5, 9))] }, NOW, "strength").met).toBe(true);
  });
});

describe("the other goals", () => {
  it("cardio: Zone 2 minutes this week against the target", () => {
    const data = base({ preferences: preferences({ zone2TargetMinPerWeek: 120 }), cardioSessions: [cardio(at(2026, 3, 3, 9), { zoneSeconds: [0, 2700, 0, 0, 0], durationS: 2700 })] });
    expect(categoryGoal(data, NOW, "cardio")).toMatchObject({ target: 120, label: "120 min of Zone 2 a week", progress: "45 of 120 min this week", met: false });
  });

  it("stability: mobility sessions this week, warm-ups aside", () => {
    const data = base({ preferences: preferences({ stabilitySessionsTarget: 2 }), mobilitySessions: [mobility(at(2026, 3, 3, 9)), mobility(at(2026, 3, 4, 9)), mobility(at(2026, 3, 4, 10), { kind: "warmup" })] });
    expect(categoryGoal(data, NOW, "stability")).toMatchObject({ target: 2, label: "2 mobility sessions a week", progress: "2 of 2 this week", met: true });
  });

  it("nutrition: today's protein against the daily target", () => {
    const data = base({ preferences: preferences({ proteinTargetG: 150 }), proteinEntries: [protein(NOW - 3_600_000, 90)] });
    expect(categoryGoal(data, NOW, "nutrition")).toMatchObject({ target: 150, period: "day", label: "150 g of protein a day", progress: "90 of 150 g today", met: false });
  });

  it("sleep: last night against the goal, or not logged", () => {
    expect(categoryGoal(base(), NOW, "sleep")).toMatchObject({ target: 7, label: "7 h a night", progress: "Last night not logged", value: null, met: false });
    const data = base({ preferences: preferences({ sleepTargetH: 8 }), bodyMetrics: [metric("sleep", NOW, 7.5)] });
    expect(categoryGoal(data, NOW, "sleep")).toMatchObject({ target: 8, label: "8 h a night", progress: "7.5 of 8 h last night", value: 7.5, met: false });
  });

  it("mind: practice days this week; a goal of 7 reads as every day", () => {
    const data = base({ bodyMetrics: [metric("journal", at(2026, 3, 2, 9), 1), metric("meditation", at(2026, 3, 4, 9), 10), metric("journal", at(2026, 3, 4, 9), 1), metric("journal", at(2026, 2, 28, 9), 1)] });
    expect(categoryGoal(data, NOW, "mind")).toMatchObject({ target: 5, label: "5 days a week", progress: "2 of 5 days this week", met: false });
    expect(categoryGoal({ ...data, preferences: preferences({ mindDaysTarget: 7 }) }, NOW, "mind").label).toBe("Every day");
  });

  it("steps: today against the daily target", () => {
    const data = base({ preferences: preferences({ stepsTarget: 10000 }), bodyMetrics: [metric("steps", NOW, 11250)] });
    expect(categoryGoal(data, NOW, "steps")).toMatchObject({ target: 10000, label: "10,000 steps a day", progress: "11,250 of 10,000 today", met: true });
    expect(categoryGoal(base(), NOW, "steps").progress).toBe("Today not logged");
  });

  it("alcohol: a limit, met by staying at or under it once something is logged", () => {
    expect(categoryGoal(base(), NOW, "alcohol")).toMatchObject({ limit: true, label: "At most 7 drinks a week", progress: "Nothing logged this week", met: false, value: null });
    const data = base({ preferences: preferences({ alcoholWeeklyLimit: 4 }), bodyMetrics: [metric("alcohol", at(2026, 3, 2, 9), 2), metric("alcohol", at(2026, 3, 3, 9), 0), metric("alcohol", at(2026, 3, 4, 9), 3)] });
    expect(categoryGoal(data, NOW, "alcohol")).toMatchObject({ target: 4, progress: "5 of 4 this week", met: false, fraction: 1 });
    expect(categoryGoal({ ...data, preferences: preferences({ alcoholWeeklyLimit: 0 }) }, NOW, "alcohol").label).toBe("No drinks");
  });

  it("every category has one", () => {
    const all = categoryGoals(base(), NOW);
    expect(Object.keys(all).sort()).toEqual(["alcohol", "cardio", "mind", "nutrition", "sleep", "stability", "steps", "strength"]);
    for (const g of Object.values(all)) expect(g.label.length).toBeGreaterThan(0);
  });
});

describe("scores follow the goal", () => {
  it("sleep: a night is scored against the person's own goal", () => {
    expect(sleepNightScore(7)).toBe(100);
    expect(sleepNightScore(7, 8)).toBe(67);
    expect(sleepNightScore(8, 8)).toBe(100);
    expect(sleepNightScore(6, 6)).toBe(100);
    // A goal above 9 hours still leaves an hour of headroom.
    expect(sleepNightScore(10.5, 10)).toBe(100);
    const week = Array.from({ length: 7 }, (_, i) => metric("sleep", NOW - i * 86_400_000, 7));
    expect(sleepScore(base({ bodyMetrics: week }), NOW).score).toBe(100);
    expect(sleepScore(base({ bodyMetrics: week, preferences: preferences({ sleepTargetH: 8 }) }), NOW).components[0]!.score).toBe(67);
  });

  it("stability: mobility practice is scored against the person's own goal", () => {
    const sessions = [mobility(NOW - 86_400_000), mobility(NOW - 2 * 86_400_000)];
    const of = (prefs: ReturnType<typeof preferences>) => stabilityScore(base({ mobilitySessions: sessions, preferences: prefs }), NOW).components.find((c) => c.key === "mobility")!.score;
    expect(of(preferences())).toBe(67);
    expect(of(preferences({ stabilitySessionsTarget: 2 }))).toBe(100);
    expect(of(preferences({ stabilitySessionsTarget: 4 }))).toBe(50);
  });
});
