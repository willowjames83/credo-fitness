import { describe, expect, it } from "vitest";
import { at, emptyData, profile, workout } from "../testing/fixtures";
import type { BodyMetric } from "../types";
import { currentBodyMassKg, latestBodyMetric } from "./current";

const metric = (day: string, value: number, updatedAt: number, kind: BodyMetric["kind"] = "weight"): BodyMetric => ({
  id: `${kind}-${day}`,
  createdAt: updatedAt,
  updatedAt,
  day,
  kind,
  value,
  source: "manual",
});

describe("currentBodyMassKg", () => {
  it("uses the profile weight without metrics", () => {
    expect(currentBodyMassKg(emptyData({ profile: profile({ massKg: 80 }) }), at(2026, 3, 1))).toBe(80);
  });

  it("uses a newer weigh-in over the profile", () => {
    const data = emptyData({
      profile: profile({ massKg: 80, updatedAt: at(2026, 1, 1) }),
      bodyMetrics: [metric("2026-02-10", 78.5, at(2026, 2, 10))],
    });
    expect(currentBodyMassKg(data, at(2026, 3, 1))).toBe(78.5);
    // Before the weigh-in the profile applies.
    expect(currentBodyMassKg(data, at(2026, 2, 1))).toBe(80);
  });

  it("keeps the newest weigh-in when an unrelated profile field is edited later", () => {
    // The profile still carries the onboarding weight; editing the name bumps updatedAt.
    const data = emptyData({
      profile: profile({ massKg: 82, name: "Renamed", updatedAt: at(2026, 2, 20) }),
      bodyMetrics: [metric("2026-02-10", 78.5, at(2026, 2, 10))],
    });
    expect(currentBodyMassKg(data, at(2026, 3, 1))).toBe(78.5);
  });

  it("takes the newest entry by day, then by edit, ignoring deleted and future entries", () => {
    const data = emptyData({
      profile: profile({ massKg: 90, updatedAt: at(2026, 4, 1) }),
      bodyMetrics: [
        metric("2026-02-10", 78.5, at(2026, 2, 10)),
        { ...metric("2026-02-12", 79, at(2026, 2, 12)), id: "a" },
        { ...metric("2026-02-12", 79.4, at(2026, 2, 13)), id: "b" },
        { ...metric("2026-02-14", 70, at(2026, 2, 14)), id: "c", deletedAt: at(2026, 2, 15) },
        { ...metric("2026-03-20", 81, at(2026, 2, 14)), id: "d" },
      ],
    });
    expect(currentBodyMassKg(data, at(2026, 3, 1))).toBe(79.4);
    expect(currentBodyMassKg(data, at(2026, 3, 21))).toBe(81);
  });

  it("falls back to the profile, then workouts, then 0", () => {
    expect(currentBodyMassKg(emptyData({ profile: profile({ massKg: 82 }) }), at(2026, 3, 1))).toBe(82);
    expect(currentBodyMassKg(emptyData({ workouts: [workout(at(2026, 1, 1), [], { bodyMassKg: 90 })] }), at(2026, 3, 1))).toBe(90);
    expect(currentBodyMassKg(emptyData({ profile: profile({ massKg: 0 }), workouts: [workout(at(2026, 1, 1), [], { bodyMassKg: 90 })] }), at(2026, 3, 1))).toBe(90);
    expect(currentBodyMassKg(emptyData(), at(2026, 3, 1))).toBe(0);
  });

  it("finds the latest metric of a kind", () => {
    const data = emptyData({ bodyMetrics: [metric("2026-02-01", 60, 1, "resting_hr"), metric("2026-02-20", 55, 2, "resting_hr")] });
    expect(latestBodyMetric(data, "resting_hr", at(2026, 3, 1))).toEqual({ value: 55, day: "2026-02-20" });
    expect(latestBodyMetric(data, "resting_hr", at(2026, 2, 5))).toEqual({ value: 60, day: "2026-02-01" });
    expect(latestBodyMetric(data, "hrv", at(2026, 3, 1))).toBeNull();
  });
});
