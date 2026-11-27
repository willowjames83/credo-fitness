import { describe, expect, it } from "vitest";
import { DAY, at, cardio } from "../testing/fixtures";
import {
  maxHeartRate,
  tanakaMaxHr,
  weeklyCardioMinutes,
  weeklySessionCounts,
  weeklyZone2Minutes,
  weeklyZoneMinutes,
  zoneBoundaries,
  zoneForHr,
  zoneForRpe,
  zoneSecondsFor,
} from "./zones";

const MAX = 180;

describe("max heart rate and zones", () => {
  it("uses Tanaka unless overridden", () => {
    expect(tanakaMaxHr(40)).toBe(180);
    expect(maxHeartRate(40)).toBe(180);
    expect(maxHeartRate(40, 191)).toBe(191);
    expect(maxHeartRate(40, 0)).toBe(180);
  });

  it("builds five zone boundaries", () => {
    const z = zoneBoundaries(180);
    expect(z).toHaveLength(5);
    expect(z[1]).toEqual({ zone: 2, minBpm: 108, maxBpm: 126 });
    expect(z[4]!.maxBpm).toBe(180);
  });

  it("classifies heart rates and RPE", () => {
    expect(zoneForHr(80, MAX)).toBe(1);
    expect(zoneForHr(115, MAX)).toBe(2);
    expect(zoneForHr(126, MAX)).toBe(3);
    expect(zoneForHr(170, MAX)).toBe(5);
    expect(zoneForHr(200, MAX)).toBe(5);
    expect([2, 4, 6, 8, 10].map(zoneForRpe)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("zoneSecondsFor", () => {
  const t = at(2026, 3, 2);

  it("prefers recorded zones", () => {
    const s = cardio(t, { zoneSeconds: [60, 1200, 300, 0, 0] });
    expect(zoneSecondsFor(s, { maxHr: MAX })).toEqual({ seconds: [60, 1200, 300, 0, 0], source: "recorded" });
  });

  it("falls back to average heart rate", () => {
    const s = cardio(t, { avgHr: 118, durationS: 2400, protocol: "free" });
    expect(zoneSecondsFor(s, { maxHr: MAX })).toEqual({ seconds: [0, 2400, 0, 0, 0], source: "heart_rate" });
  });

  it("estimates from protocol structure", () => {
    const fourByFour = cardio(t, { protocol: "norwegian_4x4", durationS: 40 * 60 });
    const r = zoneSecondsFor(fourByFour, { maxHr: MAX });
    expect(r.source).toBe("protocol");
    expect(r.seconds.reduce((a, b) => a + b, 0)).toBe(40 * 60);
    expect(r.seconds[3]! + r.seconds[4]!).toBeGreaterThanOrEqual(16 * 60);
    const z2 = zoneSecondsFor(cardio(t, { protocol: "zone2", durationS: 60 * 60 }), { maxHr: MAX });
    expect(z2.seconds[1]).toBeGreaterThan(45 * 60);
    expect(z2.seconds.reduce((a, b) => a + b, 0)).toBe(3600);
  });

  it("falls back to RPE, then activity type", () => {
    expect(zoneSecondsFor(cardio(t, { protocol: "free", rpe: 8, durationS: 600 }), { maxHr: MAX }).seconds).toEqual([0, 0, 0, 600, 0]);
    expect(zoneSecondsFor(cardio(t, { protocol: "free", type: "walk", durationS: 600 }), { maxHr: MAX })).toEqual({
      seconds: [600, 0, 0, 0, 0],
      source: "type",
    });
  });
});

describe("weekly minutes", () => {
  // Thursday 26 Nov 2026; the ISO week started Monday 23 Nov.
  const asOf = at(2026, 11, 26, 20);
  const sessions = [
    cardio(at(2026, 11, 23, 7), { zoneSeconds: [0, 1800, 0, 0, 0], durationS: 1800 }),
    cardio(at(2026, 11, 25, 7), { zoneSeconds: [300, 1500, 600, 300, 0], durationS: 2700 }),
    cardio(at(2026, 11, 21, 7), { zoneSeconds: [0, 2700, 0, 0, 0], durationS: 2700 }), // last week (Saturday)
    cardio(at(2026, 11, 24, 7), { zoneSeconds: [0, 9999, 0, 0, 0], durationS: 9999, deletedAt: 1 }),
  ];

  it("sums zone 2+ minutes for the calendar week", () => {
    expect(weeklyZone2Minutes(sessions, { asOf, maxHr: MAX })).toBe(30 + 25 + 10 + 5);
    expect(weeklyZone2Minutes(sessions, { asOf, maxHr: MAX, strict: true })).toBe(55);
    expect(weeklyZoneMinutes(sessions, { asOf, maxHr: MAX })[0]).toBe(5);
    expect(weeklyCardioMinutes(sessions, { asOf })).toBe(75);
  });

  it("supports a rolling 7-day window", () => {
    expect(weeklyZone2Minutes(sessions, { asOf, maxHr: MAX, mode: "rolling", strict: true })).toBe(100);
  });

  it("counts sessions per week", () => {
    expect(weeklySessionCounts(sessions, asOf, 3)).toEqual([0, 1, 2]);
    expect(weeklySessionCounts(sessions, asOf + 14 * DAY, 1)).toEqual([0]);
  });
});
