import { describe, expect, it } from "vitest";
import { at, emptyData, preferences, profile, workout } from "../testing/fixtures";
import type { Program } from "../types";
import { weekVolumeSummary } from "./week-summary";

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

describe("weekVolumeSummary", () => {
  it("is null without an active program", () => {
    expect(weekVolumeSummary(emptyData({ profile: profile(), preferences: preferences() }), NOW)).toBeNull();
  });

  it("totals logged against planned and lists the muscles the week leaves outside their band", () => {
    const data = emptyData({
      profile: profile({ goal: "build_muscle" }),
      preferences: preferences(),
      programs: [program],
      programState: { id: "me", createdAt: 0, updatedAt: 0, activeProgramId: "p", startedAt: 0, week: 1, nextDayIndex: 1 },
      workouts: [workout(at(2026, 3, 3), [{ id: "bench_press", sets: [[80, 8], [80, 8], [80, 8], [80, 8]] }], { programId: "p" })],
    });
    const s = weekVolumeSummary(data, NOW)!;
    expect(s).toMatchObject({ logged: 4, planned: 8, remaining: 4 });
    // Four chest sets against a 12–18 band: chest stays under it.
    expect(s.below).toContain("chest");
    expect(s.above).toEqual([]);
  });
});
