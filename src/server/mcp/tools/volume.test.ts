import { describe, expect, it } from "vitest";
import { ASOF, heavyUser } from "@/domain/coach/testing";
import { ALL_TOOLS } from "../server";
import { ToolFailure } from "./define";
import { MAX_VOLUME_WEEKS, blockReport, volumeReport } from "./volume";

const DAY = 86_400_000;

describe("get_volume", () => {
  it("reports weekly hard sets per muscle against the band, oldest first, in the user's unit", () => {
    const data = heavyUser();
    const kg = volumeReport(data, { from: ASOF - 27 * DAY, to: ASOF, now: ASOF, unit: "kg" });
    const lb = volumeReport(data, { from: ASOF - 27 * DAY, to: ASOF, now: ASOF, unit: "lb" });
    expect(kg.weeks.length).toBeGreaterThanOrEqual(4);
    expect(kg.weeks.map((w) => w.week)).toEqual([...kg.weeks.map((w) => w.week)].sort());
    const busy = kg.weeks.find((w) => w.workingSets > 0)!;
    expect(busy.muscles).toHaveLength(12);
    expect(busy.muscles.every((m) => ["excluded", "below", "in", "above"].includes(m.status))).toBe(true);
    const i = kg.weeks.indexOf(busy);
    expect(lb.weeks[i]!.volumeLoad).toBeGreaterThan(busy.volumeLoad);
  });

  it("includes this week's planned versus logged sets for the active program", () => {
    const r = volumeReport(heavyUser(), { from: ASOF - 6 * DAY, to: ASOF, now: ASOF, unit: "kg" });
    expect(r.thisWeek).not.toBeNull();
    expect(r.thisWeek!.totals.projected).toBeCloseTo(r.thisWeek!.totals.logged + r.thisWeek!.totals.remaining, 0);
  });

  it("refuses an over-long range", () => {
    expect(() => volumeReport(heavyUser(), { from: ASOF - (MAX_VOLUME_WEEKS + 4) * 7 * DAY, to: ASOF, now: ASOF, unit: "kg" })).toThrow(ToolFailure);
  });
});

describe("get_block_status", () => {
  it("explains the block position for the active program", () => {
    const r = blockReport(heavyUser(), ASOF);
    expect(r.block).not.toBeNull();
    expect(r.block!.blockWeeks).toBeGreaterThan(0);
    expect(r.block!.detail.length).toBeGreaterThan(10);
    expect(r.block!.effortStandard).toContain("1–2 reps in reserve");
  });

  it("is null without an active program", () => {
    const data = heavyUser();
    data.programState = null;
    expect(blockReport(data, ASOF)).toEqual({ block: null, layoff: null });
  });

  it("is registered as a read tool", () => {
    for (const name of ["get_volume", "get_block_status"]) {
      expect(ALL_TOOLS.find((t) => t.name === name)?.kind).toBe("read");
    }
  });
});
