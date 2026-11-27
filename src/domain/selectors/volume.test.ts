import { describe, expect, it } from "vitest";
import { at, emptyData, preferences, profile, workout } from "../testing/fixtures";
import type { Program } from "../types";
import { loggedVolume, plannedVsLogged, sessionVolume } from "./volume";

const NOW = at(2026, 3, 5, 20); // Thursday
const program: Program = {
  id: "p",
  createdAt: 0,
  updatedAt: 0,
  name: "P",
  summary: "P",
  source: "custom",
  goal: "build_muscle",
  difficulty: "intermediate",
  daysPerWeek: 2,
  progression: "double",
  blockWeeks: 6,
  days: [
    { id: "a", label: "A", focus: ["chest"], exercises: [{ exerciseId: "bench_press", sets: 4, repMin: 8, repMax: 12, restS: 90 }] },
    { id: "b", label: "B", focus: ["back"], exercises: [{ exerciseId: "barbell_row", sets: 4, repMin: 8, repMax: 12, restS: 90 }] },
  ],
};

describe("sessionVolume", () => {
  it("counts hard sets (RIR ≤ 4 or unknown), muscles, patterns and volume load", () => {
    const w = workout(at(2026, 3, 3), [
      { id: "bench_press", sets: [[80, 8, 2], [80, 8, 5], [80, 8]] },
      { id: "db_bench_press", sets: [[30, 10]] },
      { id: "pullup", sets: [[0, 8], [10, 6]] },
    ]);
    const v = sessionVolume(w);
    expect(v.workingSets).toBe(6);
    expect(v.hardSets).toBe(5); // the RIR 5 set is not hard
    expect(v.muscles.chest).toBe(3);
    expect(v.patterns.push).toBe(4);
    // 80 × 8 × 3 + 30 × 10 × 2 (per hand × 2) + 10 × 6 (added load only).
    expect(v.volumeLoadKg).toBe(1920 + 600 + 60);
  });
});

describe("loggedVolume", () => {
  it("groups by ISO week with bands and status", () => {
    const data = emptyData({
      profile: profile({ goal: "build_muscle" }),
      preferences: preferences(),
      workouts: [workout(at(2026, 3, 3), [{ id: "bench_press", sets: [[80, 8], [80, 8]] }]), workout(at(2026, 2, 24), [{ id: "bench_press", sets: [[80, 8]] }])],
    });
    const lv = loggedVolume(data, { asOf: NOW, weeks: 2 });
    expect(lv.weeks).toHaveLength(2);
    expect(lv.weeks[1]!.week).toBe("2026-W10");
    expect(lv.weeks[1]!.hardSets).toBe(2);
    expect(lv.weeks[0]!.hardSets).toBe(1);
    const chest = lv.weeks[1]!.muscles.find((m) => m.muscle === "chest")!;
    expect(chest).toMatchObject({ sets: 2, min: 12, max: 18, status: "below" });
    expect(JSON.parse(JSON.stringify(lv))).toEqual(lv);
  });
});

describe("plannedVsLogged", () => {
  it("compares the plan's week with what is logged and what the remaining sessions add", () => {
    const data = emptyData({
      profile: profile({ goal: "build_muscle" }),
      preferences: preferences(),
      programs: [program],
      programState: { id: "me", createdAt: 0, updatedAt: 0, activeProgramId: "p", startedAt: 0, week: 1, nextDayIndex: 1 },
      workouts: [workout(at(2026, 3, 3), [{ id: "bench_press", sets: [[80, 8], [80, 8], [80, 8], [80, 8]] }], { programId: "p" })],
    });
    const r = plannedVsLogged(data, NOW);
    expect(r.planned.chest).toBe(4);
    expect(r.logged.chest).toBe(4);
    expect(r.remainingDayIds).toEqual(["b"]);
    expect(r.remaining.back).toBe(4);
    expect(r.projected.back).toBe(4);
    expect(r.totals).toEqual({ planned: 8, logged: 4, remaining: 4, projected: 8 });
  });
});
