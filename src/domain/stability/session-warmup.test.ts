import { describe, expect, it } from "vitest";
import { at, mobility } from "../testing/fixtures";
import { MS_PER_MIN } from "../units";
import { includesBig3, linkableWarmup, stabilityWeek, warmupInputFor } from "./session-warmup";

describe("warmupInputFor", () => {
  it("collects patterns and regions from the session's exercises", () => {
    const input = warmupInputFor([
      { exerciseId: "back_squat" },
      { exerciseId: "bench_press" },
      { exerciseId: "nope" },
    ]);
    expect(input.patterns.sort()).toEqual(["push", "squat"]);
    expect(input.regions).toEqual(expect.arrayContaining(["legs", "chest"]));
  });

  it("leaves isolation out of the patterns", () => {
    const input = warmupInputFor([{ exerciseId: "preacher_curl" }]);
    expect(input.regions).toEqual(["arms"]);
    expect(input.patterns).toEqual([]);
  });
});

describe("linkableWarmup", () => {
  const start = at(2026, 11, 27, 9);
  const warm = (minutesBefore: number, over: Parameters<typeof mobility>[1] = {}) =>
    mobility(start - minutesBefore * MS_PER_MIN - 6 * MS_PER_MIN, {
      kind: "warmup",
      durationS: 6 * 60,
      ...over,
    });

  it("finds the latest warm-up that ended within 45 minutes", () => {
    const a = warm(30);
    const b = warm(10);
    expect(linkableWarmup([a, b], start)?.id).toBe(b.id);
    expect(linkableWarmup([warm(46)], start)).toBeNull();
    expect(linkableWarmup([warm(-3)], start)).not.toBeNull(); // finished just after starting
  });

  it("skips linked, deleted and non-warm-up sessions", () => {
    expect(linkableWarmup([warm(5, { workoutId: "w1" })], start)).toBeNull();
    expect(linkableWarmup([warm(5, { deletedAt: start })], start)).toBeNull();
    expect(linkableWarmup([warm(5, { kind: "mobility" })], start)).toBeNull();
  });
});

describe("stabilityWeek", () => {
  it("sums this week's practice and McGill days", () => {
    const big3 = ["mcgill_curlup", "side_plank", "bird_dog", "cat_cow"];
    const sessions = [
      mobility(at(2026, 11, 22, 9), { durationS: 600 }), // last week (Sunday)
      mobility(at(2026, 11, 23, 9), { durationS: 600, drillIds: big3 }),
      mobility(at(2026, 11, 23, 18), { durationS: 300, drillIds: big3 }),
      mobility(at(2026, 11, 25, 9), { durationS: 450, drillIds: ["cat_cow"] }),
      mobility(at(2026, 11, 26, 9), { durationS: 450, deletedAt: 1 }),
    ];
    const week = stabilityWeek(sessions, at(2026, 11, 27, 12));
    expect(week).toEqual({
      sessions: 3,
      minutes: 23,
      mcgillDays: 1,
      days: ["2026-11-23", "2026-11-25"],
    });
    expect(includesBig3({ drillIds: ["side_plank"] })).toBe(false);
  });
});
