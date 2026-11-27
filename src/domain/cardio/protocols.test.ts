import { describe, expect, it } from "vitest";
import type { CardioProtocol } from "../types";
import {
  CARDIO_PROTOCOLS,
  CARDIO_PROTOCOL_LIST,
  buildIntervalPlan,
  segmentAt,
  zoneSecondsFromPlan,
  type IntervalPlan,
} from "./protocols";

const ALL: CardioProtocol[] = ["zone2", "norwegian_4x4", "intervals", "tempo", "free"];
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("CARDIO_PROTOCOLS", () => {
  it("defines every protocol with copy and a structure", () => {
    expect(CARDIO_PROTOCOL_LIST.map((p) => p.id)).toEqual(ALL);
    for (const id of ALL) {
      const def = CARDIO_PROTOCOLS[id];
      expect(def.id).toBe(id);
      expect(def.name.length).toBeGreaterThan(0);
      expect(def.summary.length).toBeGreaterThan(10);
      expect(def.purpose.length).toBeGreaterThan(20);
      expect(def.feel.length).toBeGreaterThanOrEqual(2);
      for (const cue of def.feel) expect(cue).toMatch(/^[A-Z].*\.$/);
      if (def.targetZone !== null) {
        expect(def.zoneRange).not.toBeNull();
        expect(def.targetZone).toBeGreaterThanOrEqual(def.zoneRange![0]);
        expect(def.targetZone).toBeLessThanOrEqual(def.zoneRange![1]);
      }
    }
  });

  it("targets the right zones", () => {
    expect(CARDIO_PROTOCOLS.zone2.targetZone).toBe(2);
    expect(CARDIO_PROTOCOLS.norwegian_4x4.zoneRange).toEqual([4, 5]);
    expect(CARDIO_PROTOCOLS.free.targetZone).toBeNull();
  });
});

describe("buildIntervalPlan", () => {
  it("Norwegian 4×4 defaults to 43 minutes: 10 warm-up, 4 × (4 hard + 3 easy), 5 cool-down", () => {
    const plan = buildIntervalPlan("norwegian_4x4");
    expect(plan.totalDurationS).toBe(43 * 60);
    expect(plan.segments.map((s) => [s.kind, s.durationS / 60])).toEqual([
      ["warmup", 10],
      ["work", 4],
      ["recover", 3],
      ["work", 4],
      ["recover", 3],
      ["work", 4],
      ["recover", 3],
      ["work", 4],
      ["recover", 3],
      ["cooldown", 5],
    ]);
    const work = plan.segments.filter((s) => s.kind === "work");
    expect(work.map((s) => s.label)).toEqual([
      "Interval 1 of 4",
      "Interval 2 of 4",
      "Interval 3 of 4",
      "Interval 4 of 4",
    ]);
    expect(work.every((s) => s.targetZone === 4 && s.zoneRange?.[1] === 5)).toBe(true);
  });

  it("Zone 2 is one steady 45-minute block in zone 2", () => {
    const plan = buildIntervalPlan("zone2");
    expect(plan.segments).toHaveLength(1);
    expect(plan.segments[0]).toMatchObject({
      kind: "steady",
      durationS: 2700,
      targetZone: 2,
      startS: 0,
      round: null,
    });
    expect(plan.totalDurationS).toBe(2700);
    expect(buildIntervalPlan("zone2", { durationS: 3600 }).totalDurationS).toBe(3600);
  });

  it("tempo is warm-up, a zone 3 work block and cool-down", () => {
    const plan = buildIntervalPlan("tempo");
    expect(plan.segments.map((s) => s.kind)).toEqual(["warmup", "work", "cooldown"]);
    expect(plan.segments[1]?.targetZone).toBe(3);
    expect(plan.totalDurationS).toBe(35 * 60);
  });

  it("free is an open steady block with no target zone", () => {
    const plan = buildIntervalPlan("free", { durationS: 1200 });
    expect(plan.segments).toEqual([
      expect.objectContaining({
        kind: "steady",
        durationS: 1200,
        targetZone: null,
        zoneRange: null,
      }),
    ]);
  });

  it("intervals take custom work, rest and rounds", () => {
    const plan = buildIntervalPlan("intervals", {
      workS: 30,
      recoverS: 90,
      rounds: 6,
      warmupS: 300,
      cooldownS: 0,
    });
    expect(plan.totalDurationS).toBe(300 + 6 * 120);
    expect(plan.segments.filter((s) => s.kind === "work")).toHaveLength(6);
    expect(plan.segments.at(-1)).toMatchObject({ kind: "recover", round: 6 });
    expect(buildIntervalPlan("intervals").totalDurationS).toBe(10 * 60 + 10 * 120 + 5 * 60);
  });

  it("omits zero-length optional segments", () => {
    const plan = buildIntervalPlan("intervals", {
      recoverS: 0,
      warmupS: 0,
      cooldownS: 0,
      rounds: 3,
      workS: 60,
    });
    expect(plan.segments.map((s) => s.kind)).toEqual(["work", "work", "work"]);
  });

  it("chains startS so segments tile the plan exactly", () => {
    for (const id of ALL) {
      const plan = buildIntervalPlan(id);
      let t = 0;
      for (const segment of plan.segments) {
        expect(segment.startS).toBe(t);
        expect(segment.durationS).toBeGreaterThan(0);
        t += segment.durationS;
      }
      expect(plan.totalDurationS).toBe(t);
    }
  });

  it("rejects invalid options", () => {
    expect(() => buildIntervalPlan("intervals", { rounds: 0 })).toThrow(RangeError);
    expect(() => buildIntervalPlan("intervals", { rounds: 2.5 })).toThrow(RangeError);
    expect(() => buildIntervalPlan("intervals", { workS: 0 })).toThrow(RangeError);
    expect(() => buildIntervalPlan("zone2", { durationS: -5 })).toThrow(RangeError);
    expect(() => buildIntervalPlan("zone2", { warmupS: Number.NaN })).toThrow(RangeError);
    expect(() => buildIntervalPlan("nope" as CardioProtocol)).toThrow(RangeError);
  });
});

describe("segmentAt", () => {
  const plan = buildIntervalPlan("norwegian_4x4");

  it("starts in the warm-up", () => {
    const at = segmentAt(plan, 0)!;
    expect(at.index).toBe(0);
    expect(at.segment.kind).toBe("warmup");
    expect(at.remainingInSegmentS).toBe(600);
    expect(at.remainingTotalS).toBe(2580);
    expect(at.next?.label).toBe("Interval 1 of 4");
    expect(at.done).toBe(false);
  });

  it("clamps negative time to the start", () => {
    expect(segmentAt(plan, -10)!.index).toBe(0);
    expect(segmentAt(plan, -10)!.elapsedInSegmentS).toBe(0);
  });

  it("moves to the next segment exactly at a boundary", () => {
    const before = segmentAt(plan, 599.5)!;
    expect(before.index).toBe(0);
    expect(before.remainingInSegmentS).toBeCloseTo(0.5);
    const at = segmentAt(plan, 600)!;
    expect(at.index).toBe(1);
    expect(at.segment.kind).toBe("work");
    expect(at.elapsedInSegmentS).toBe(0);
    expect(at.remainingInSegmentS).toBe(240);
    expect(at.next?.kind).toBe("recover");
  });

  it("finds segments mid-plan", () => {
    const at = segmentAt(plan, 600 + 420 + 100)!; // 100 s into interval 2
    expect(at.segment.label).toBe("Interval 2 of 4");
    expect(at.elapsedInSegmentS).toBe(100);
    expect(at.remainingInSegmentS).toBe(140);
  });

  it("has no next segment during the cool-down", () => {
    const at = segmentAt(plan, 2579)!;
    expect(at.segment.kind).toBe("cooldown");
    expect(at.next).toBeNull();
    expect(at.done).toBe(false);
  });

  it("is done at and after the end", () => {
    for (const t of [2580, 9999]) {
      const at = segmentAt(plan, t)!;
      expect(at.done).toBe(true);
      expect(at.index).toBe(plan.segments.length - 1);
      expect(at.remainingInSegmentS).toBe(0);
      expect(at.remainingTotalS).toBe(0);
      expect(at.next).toBeNull();
    }
  });

  it("returns null for an empty plan", () => {
    const empty: IntervalPlan = { protocol: "free", segments: [], totalDurationS: 0 };
    expect(segmentAt(empty, 0)).toBeNull();
  });
});

describe("zoneSecondsFromPlan", () => {
  it("credits each segment's target zone", () => {
    const zones = zoneSecondsFromPlan(buildIntervalPlan("norwegian_4x4"));
    // Warm-up 600 + recoveries 4 × 180 in zone 2; work 4 × 240 in zone 4; cool-down 300 in zone 1.
    expect(zones).toEqual([300, 1320, 0, 960, 0]);
    expect(sum(zones)).toBe(2580);
  });

  it("puts a whole Zone 2 session in zone 2", () => {
    expect(zoneSecondsFromPlan(buildIntervalPlan("zone2"))).toEqual([0, 2700, 0, 0, 0]);
  });

  it("counts only completed time when stopped early", () => {
    const plan = buildIntervalPlan("norwegian_4x4");
    expect(zoneSecondsFromPlan(plan, 700)).toEqual([0, 600, 0, 100, 0]);
    expect(zoneSecondsFromPlan(plan, 0)).toEqual([0, 0, 0, 0, 0]);
    expect(zoneSecondsFromPlan(plan, 1e9)).toEqual(zoneSecondsFromPlan(plan));
  });

  it("does not count unguided free sessions", () => {
    expect(zoneSecondsFromPlan(buildIntervalPlan("free"))).toEqual([0, 0, 0, 0, 0]);
  });
});
