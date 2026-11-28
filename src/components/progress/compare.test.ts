import { describe, expect, it } from "vitest";
import { buildDemoData } from "@/data/dev-seed";

import { activityCells } from "./compare";

const NOW = new Date(2026, 10, 27, 15).getTime(); // Friday afternoon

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
