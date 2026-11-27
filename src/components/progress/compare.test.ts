import { describe, expect, it } from "vitest";
import { buildDemoData } from "@/data/dev-seed";

import { activityCells, weekVsLastWeek } from "./compare";

const NOW = new Date(2026, 10, 27, 15).getTime(); // Friday afternoon

describe("weekVsLastWeek", () => {
  const data = buildDemoData(NOW);
  it("counts this week so far and all of last week", () => {
    const { thisWeek, lastWeek } = weekVsLastWeek(data, NOW);
    // Demo user: strength Mon/Wed/Fri evenings, cardio Tue/Thu/Sat, mobility twice a week.
    expect(lastWeek.strength).toBe(3);
    expect(lastWeek.mobility).toBe(2);
    expect(thisWeek.strength).toBe(2); // Friday's session is later today
    expect(thisWeek.mobility).toBe(1);
    expect(lastWeek.proteinAvgG).toBeGreaterThan(100);
    expect(lastWeek.volumeKg).toBeGreaterThan(0);
  });

  it("is empty without data", () => {
    const { thisWeek } = weekVsLastWeek(
      {
        workouts: [],
        cardioSessions: [],
        mobilitySessions: [],
        proteinEntries: [],
        customExercises: [],
      },
      NOW,
    );
    expect(thisWeek).toEqual({
      strength: 0,
      volumeKg: 0,
      cardioMin: 0,
      mobility: 0,
      proteinAvgG: null,
    });
  });
});

describe("activityCells", () => {
  it("returns full weeks, marks today and blanks the future", () => {
    const cells = activityCells(buildDemoData(NOW), NOW, 4);
    expect(cells).toHaveLength(28);
    expect(cells[0]!.key).toBe("2026-11-02");
    const today = cells.find((c) => c.current)!;
    expect(today.key).toBe("2026-11-27");
    expect(cells.at(-1)!.value).toBeNull(); // Sunday
    expect(cells.find((c) => c.key === "2026-11-23")!.value).toBeGreaterThan(0);
  });
});
