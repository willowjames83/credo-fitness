import { describe, expect, it } from "vitest";
import { at, cardio, emptyData, preferences, profile, protein, workout } from "../testing/fixtures";
import type { BodyMetric, BodyMetricKind, ScoreCategory } from "../types";
import { addDaysToKey, dayKey } from "../units";
import { computeScores, personalComposite, weakestPillar } from "./credo";
import { alcoholScore, dailyValues, drinksScore, mindScore, sleepNightScore, sleepScore, stepsScore } from "./daily";
import { DEFAULT_IMPORTANCE, SCORE_CATEGORIES, categoryShares, enabledCategories, importanceWhenOn, scoringOf, setImportance, sharePercents } from "./personal";

const ASOF = at(2026, 11, 28, 10);
const TODAY = dayKey(ASOF);
let n = 0;
const metric = (kind: BodyMetricKind, daysAgo: number, value: number, over: Partial<BodyMetric> = {}): BodyMetric => ({
  id: `m${n++}`,
  createdAt: 0,
  updatedAt: n,
  day: addDaysToKey(TODAY, -daysAgo),
  kind,
  value,
  source: "manual",
  ...over,
});
const withMetrics = (bodyMetrics: BodyMetric[], prefs = preferences()) => emptyData({ profile: profile(), preferences: prefs, bodyMetrics });

describe("what counts", () => {
  it("defaults to the four pillars at 35/35/15/15 with the extras off", () => {
    const imp = scoringOf(null);
    expect(imp).toEqual(DEFAULT_IMPORTANCE);
    expect(enabledCategories(imp)).toEqual(["strength", "cardio", "stability", "nutrition"]);
    const shares = categoryShares(imp);
    expect(shares.strength).toBeCloseTo(0.35, 9);
    expect(shares.cardio).toBeCloseTo(0.35, 9);
    expect(shares.stability).toBeCloseTo(0.15, 9);
    expect(shares.nutrition).toBeCloseTo(0.15, 9);
    expect(shares.sleep).toBe(0);
    expect(sharePercents(shares)).toMatchObject({ strength: 35, cardio: 35, stability: 15, nutrition: 15, sleep: 0 });
  });

  it("switching a category on, off or re-weighting it changes every share", () => {
    const prefs = preferences({ scoring: { sleep: "medium", cardio: "off", stability: "high" } });
    const imp = scoringOf(prefs);
    expect(enabledCategories(imp)).toEqual(["strength", "stability", "nutrition", "sleep"]);
    const shares = categoryShares(imp);
    // high 35 + high 35 + low 15 + medium 25 = 110
    expect(shares.strength).toBeCloseTo(35 / 110, 9);
    expect(shares.sleep).toBeCloseTo(25 / 110, 9);
    expect(shares.cardio).toBe(0);
    const pct = sharePercents(shares);
    expect(SCORE_CATEGORIES.reduce((a, c) => a + pct[c], 0)).toBe(100);
  });

  it("an extra switches on at medium, a pillar at its default; settings merge", () => {
    expect(importanceWhenOn("sleep")).toBe("medium");
    expect(importanceWhenOn("strength")).toBe("high");
    expect(importanceWhenOn("nutrition")).toBe("low");
    expect(setImportance(preferences({ scoring: { sleep: "high" } }), "steps", "low")).toEqual({ scoring: { sleep: "high", steps: "low" } });
  });

  it("never lets everything be off", () => {
    const off = Object.fromEntries(SCORE_CATEGORIES.map((c) => [c, "off"])) as Record<ScoreCategory, "off">;
    expect(scoringOf(preferences({ scoring: off }))).toEqual(DEFAULT_IMPORTANCE);
  });
});

describe("daily values", () => {
  it("takes the latest edit of a day and ignores deleted and later days", () => {
    const m = [metric("steps", 1, 5000), metric("steps", 1, 9000), metric("steps", 2, 4000, { deletedAt: 5 }), metric("steps", -1, 1)];
    const v = dailyValues(m, "steps", TODAY);
    expect(v.get(addDaysToKey(TODAY, -1))).toBe(9000);
    expect(v.size).toBe(1);
  });
});

describe("sleepScore", () => {
  it("scores a night by distance from 7–9 hours", () => {
    expect(sleepNightScore(7)).toBe(100);
    expect(sleepNightScore(8.5)).toBe(100);
    expect(sleepNightScore(5.5)).toBe(50);
    expect(sleepNightScore(4)).toBe(0);
    expect(sleepNightScore(10)).toBe(80);
    expect(sleepNightScore(14)).toBe(60);
  });

  it("is null with no nights, and blends duration with logging", () => {
    expect(sleepScore(withMetrics([]), ASOF).score).toBeNull();
    const week = Array.from({ length: 7 }, (_, i) => metric("sleep", i, 8));
    const full = sleepScore(withMetrics(week), ASOF);
    expect(full.score).toBe(100);
    expect(full.label).toBe("Well rested");
    // One good night: duration 100 × 0.7 + logging 20 × 0.3 = 76.
    expect(sleepScore(withMetrics([metric("sleep", 0, 8)]), ASOF).score).toBe(76);
  });

  it("adds quality once a night is rated, and ignores a rating with no hours", () => {
    const week = Array.from({ length: 7 }, (_, i) => metric("sleep", i, 8));
    // Duration 100 × 0.45 + quality × 0.25 + logging 100 × 0.3.
    const poor = sleepScore(withMetrics([...week, metric("sleep_quality", 0, 1)]), ASOF);
    expect(poor.score).toBe(81);
    expect(poor.components.map((c) => [c.key, c.weight])).toEqual([["duration", 0.45], ["quality", 0.25], ["logging", 0.3]]);
    const mixed = sleepScore(withMetrics([...week, metric("sleep_quality", 0, 4), metric("sleep_quality", 1, 2)]), ASOF);
    expect(mixed.score).toBe(95);
    expect(mixed.components[1]).toMatchObject({ score: 80, detail: "1 of 2 rated nights good or great" });
    expect(sleepScore(withMetrics([metric("sleep", 0, 8), metric("sleep_quality", 1, 1)]), ASOF).score).toBe(76);
    expect(sleepScore(withMetrics([metric("sleep_quality", 0, 4)]), ASOF).score).toBeNull();
  });

  it("does not drop in the morning before today is logged", () => {
    const yesterdayBack = Array.from({ length: 7 }, (_, i) => metric("sleep", i + 1, 7.5));
    expect(sleepScore(withMetrics(yesterdayBack), ASOF).score).toBe(100);
  });
});

describe("mindScore", () => {
  it("counts days with a meditation or a journal entry against the target", () => {
    expect(mindScore(withMetrics([]), ASOF).score).toBeNull();
    const m = [metric("meditation", 0, 10), metric("journal", 0, 1), metric("journal", 1, 1), metric("meditation", 3, 20)];
    const s = mindScore(withMetrics(m), ASOF);
    // 3 practice days of a target of 5.
    expect(s.score).toBe(60);
    expect(s.components[0]!.detail).toContain("30 min meditated");
    expect(s.components[0]!.detail).toContain("journaled 2 days");
    const five = Array.from({ length: 5 }, (_, i) => metric("journal", i, 1));
    expect(mindScore(withMetrics(five), ASOF).score).toBe(100);
    expect(mindScore(withMetrics(five, preferences({ mindDaysTarget: 7 })), ASOF).score).toBe(71);
  });
});

describe("stepsScore", () => {
  it("scores the average of logged days against the target", () => {
    const week = Array.from({ length: 7 }, (_, i) => metric("steps", i, 8000));
    // At target: 90 × 0.7 + 100 × 0.3 = 93.
    expect(stepsScore(withMetrics(week), ASOF).score).toBe(93);
    expect(stepsScore(withMetrics(week, preferences({ stepsTarget: 16000 })), ASOF).components[0]!.score).toBe(45);
    expect(stepsScore(withMetrics([]), ASOF).score).toBeNull();
  });
});

describe("alcoholScore", () => {
  it("is 100 for none, 70 at the limit and 0 at twice it", () => {
    expect(drinksScore(0, 7)).toBe(100);
    expect(drinksScore(7, 7)).toBe(70);
    expect(drinksScore(14, 7)).toBe(0);
    expect(drinksScore(3.5, 7)).toBe(85);
    expect(drinksScore(2, 0)).toBe(70);
  });

  it("counts a logged dry day, and is null with nothing logged", () => {
    expect(alcoholScore(withMetrics([]), ASOF).score).toBeNull();
    const dry = Array.from({ length: 7 }, (_, i) => metric("alcohol", i, 0));
    expect(alcoholScore(withMetrics(dry), ASOF).score).toBe(100);
    // Two drinks a day, every day: 14 a week against 7.
    const heavy = Array.from({ length: 7 }, (_, i) => metric("alcohol", i, 2));
    expect(alcoholScore(withMetrics(heavy), ASOF).components[0]!.score).toBe(0);
  });
});

describe("the personal Credo Score", () => {
  const training = {
    workouts: [workout(ASOF - 86_400_000, [{ id: "bench_press", sets: [[80, 5]] }, { id: "back_squat", sets: [[100, 5]] }])],
    cardioSessions: [cardio(ASOF - 2 * 86_400_000)],
    proteinEntries: [protein(ASOF - 3_600_000, 140)],
  };
  const sleepWeek = Array.from({ length: 7 }, (_, i) => metric("sleep", i, 8));

  it("is unchanged by logged extras until they are switched on", () => {
    const base = computeScores(emptyData({ profile: profile(), preferences: preferences(), ...training }), ASOF);
    const logged = computeScores(emptyData({ profile: profile(), preferences: preferences(), ...training, bodyMetrics: sleepWeek }), ASOF);
    expect(logged.credo).toBe(base.credo);
    expect(logged.categories.sleep.score).toBe(100);
    expect(logged.enabled).toEqual(["strength", "cardio", "stability", "nutrition"]);
  });

  it("counts an extra once it is on, by its importance", () => {
    const data = (scoring: NonNullable<ReturnType<typeof preferences>["scoring"]>) =>
      emptyData({ profile: profile(), preferences: preferences({ scoring }), ...training, bodyMetrics: sleepWeek });
    const off = computeScores(data({}), ASOF);
    const low = computeScores(data({ sleep: "low" }), ASOF);
    const high = computeScores(data({ sleep: "high" }), ASOF);
    expect(off.credo!).toBeLessThan(100);
    expect(low.credo!).toBeGreaterThan(off.credo!);
    expect(high.credo!).toBeGreaterThan(low.credo!);
    expect(high.enabled).toContain("sleep");
    expect(high.shares.sleep).toBeCloseTo(35 / 135, 9);
  });

  it("leaves a switched-off pillar out of the total and never flags it", () => {
    const on = computeScores(emptyData({ profile: profile(), preferences: preferences(), ...training }), ASOF);
    expect(weakestPillar(on)).toBe("stability");
    const off = computeScores(emptyData({ profile: profile(), preferences: preferences({ scoring: { stability: "off" } }), ...training }), ASOF);
    expect(off.enabled).not.toContain("stability");
    expect(weakestPillar(off)).not.toBe("stability");
    // The pillar's own score is still computed.
    expect(off.categories.stability.score).toBe(on.categories.stability.score);
  });

  it("re-normalises over the counted categories that have a score", () => {
    const cat = (pillar: ScoreCategory, score: number | null) => ({ pillar, score, label: "", components: [] });
    const categories = Object.fromEntries(SCORE_CATEGORIES.map((c) => [c, cat(c, null)])) as unknown as Parameters<typeof personalComposite>[0];
    categories.strength = cat("strength", 80);
    categories.sleep = cat("sleep", 40);
    const weights = Object.fromEntries(SCORE_CATEGORIES.map((c) => [c, 0])) as Record<ScoreCategory, number>;
    weights.strength = 35;
    weights.sleep = 15;
    weights.cardio = 35; // counted but unscored: left out
    expect(personalComposite(categories, weights)).toBe(68);
  });
});
