import { describe, expect, it } from "vitest";
import { buildIntervalPlan } from "./protocols";
import {
  activeElapsedS,
  isPaused,
  isSteadyPlan,
  pauseClock,
  planElapsedS,
  resumeClock,
  sessionDurationS,
  skipSegment,
  startClock,
  zoneSecondsForRun,
} from "./run-clock";

const T0 = 1_800_000_000_000;
const s = (seconds: number) => T0 + seconds * 1000;

describe("run clock", () => {
  it("measures elapsed time from timestamps", () => {
    const c = startClock(T0);
    expect(activeElapsedS(c, s(90))).toBe(90);
    expect(activeElapsedS(c, T0 - 5000)).toBe(0);
  });

  it("excludes paused time, across several pauses", () => {
    let c = startClock(T0);
    c = pauseClock(c, s(60));
    expect(isPaused(c)).toBe(true);
    expect(activeElapsedS(c, s(600))).toBe(60); // frozen while paused
    c = resumeClock(c, s(120));
    expect(activeElapsedS(c, s(180))).toBe(120);
    c = pauseClock(pauseClock(c, s(200)), s(250)); // double pause keeps the first
    c = resumeClock(resumeClock(c, s(260)), s(999)); // double resume is a no-op
    expect(activeElapsedS(c, s(300))).toBe(180);
  });

  it("skips to the next segment and tracks plan time separately", () => {
    const plan = buildIntervalPlan("norwegian_4x4");
    let c = startClock(T0);
    c = skipSegment(c, plan, s(60)); // skip the rest of the 10-minute warm-up
    expect(planElapsedS(c, s(60))).toBe(600);
    expect(activeElapsedS(c, s(60))).toBe(60);
    // Skipping is a no-op on the last segment.
    let end = startClock(T0);
    end = skipSegment(end, plan, s(plan.totalDurationS - 10));
    expect(end.skipped).toEqual([]);
  });

  it("caps the duration at the end of a finished plan", () => {
    const plan = buildIntervalPlan("norwegian_4x4");
    const c = startClock(T0);
    expect(sessionDurationS(c, plan, s(43 * 60))).toBe(43 * 60);
    expect(sessionDurationS(c, plan, s(60 * 60))).toBe(43 * 60);
    expect(sessionDurationS(c, null, s(60 * 60))).toBe(60 * 60);
    // A skipped warm-up shortens the session.
    const skipped = skipSegment(c, plan, s(60));
    expect(sessionDurationS(skipped, plan, s(60 * 60))).toBe(43 * 60 - 540);
  });

  it("reports zones completed, minus skipped ranges", () => {
    const plan = buildIntervalPlan("norwegian_4x4");
    const c = startClock(T0);
    expect(zoneSecondsForRun(plan, c, s(43 * 60))).toEqual([300, 1320, 0, 960, 0]);
    expect(zoneSecondsForRun(plan, c, s(5 * 60))).toEqual([0, 300, 0, 0, 0]);
    const skipped = skipSegment(c, plan, s(60));
    expect(zoneSecondsForRun(plan, skipped, s(60 * 60))).toEqual([300, 1320 - 540, 0, 960, 0]);
  });

  it("counts steady sessions in their zone past the planned length", () => {
    const plan = buildIntervalPlan("zone2");
    expect(isSteadyPlan(plan)).toBe(true);
    expect(isSteadyPlan(buildIntervalPlan("tempo"))).toBe(false);
    expect(zoneSecondsForRun(plan, startClock(T0), s(50 * 60))).toEqual([0, 3000, 0, 0, 0]);
    expect(zoneSecondsForRun(buildIntervalPlan("free"), startClock(T0), s(60))).toBeNull();
  });
});
