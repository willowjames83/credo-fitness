import { describe, expect, it } from "vitest";
import {
  adjustRest,
  formatClock,
  isRestDone,
  msToNextSecond,
  restDurationS,
  restFractionLeft,
  restRemainingS,
  setRestLength,
  startRest,
} from "./rest-timer";

const T0 = 1_700_000_000_000;

describe("rest timer", () => {
  it("counts down from timestamps, not ticks", () => {
    const t = startRest(T0, 90);
    expect(restDurationS(t)).toBe(90);
    expect(restRemainingS(t, T0)).toBe(90);
    expect(restRemainingS(t, T0 + 400)).toBe(90); // rounds up
    expect(restRemainingS(t, T0 + 1000)).toBe(89);
    // A backgrounded tab that wakes up 70 s later still shows the right time.
    expect(restRemainingS(t, T0 + 70_000)).toBe(20);
    expect(restRemainingS(t, T0 + 200_000)).toBe(0);
    expect(isRestDone(t, T0 + 89_999)).toBe(false);
    expect(isRestDone(t, T0 + 90_000)).toBe(true);
  });

  it("reports the fraction left for the ring", () => {
    const t = startRest(T0, 100);
    expect(restFractionLeft(t, T0)).toBe(1);
    expect(restFractionLeft(t, T0 + 25_000)).toBeCloseTo(0.75);
    expect(restFractionLeft(t, T0 + 500_000)).toBe(0);
    expect(restFractionLeft(startRest(T0, 0), T0)).toBe(0);
  });

  it("adds and removes time", () => {
    const t = startRest(T0, 60);
    expect(restRemainingS(adjustRest(t, 15, T0 + 10_000), T0 + 10_000)).toBe(65);
    expect(restRemainingS(adjustRest(t, -15, T0 + 10_000), T0 + 10_000)).toBe(35);
    // Never ends in the past.
    const cut = adjustRest(t, -120, T0 + 10_000);
    expect(cut.endsAt).toBe(T0 + 10_000);
    expect(isRestDone(cut, T0 + 10_000)).toBe(true);
  });

  it("restarts from now when extended after it finished", () => {
    const t = startRest(T0, 60);
    const later = T0 + 120_000;
    const ext = adjustRest(t, 15, later);
    expect(ext.startedAt).toBe(later);
    expect(restRemainingS(ext, later)).toBe(15);
  });

  it("applies a preset from now", () => {
    const t = setRestLength(startRest(T0, 60, { exerciseId: "a" }), 180, T0 + 5000);
    expect(t.exerciseId).toBe("a");
    expect(restDurationS(t)).toBe(180);
    expect(restRemainingS(t, T0 + 5000)).toBe(180);
  });

  it("aligns display ticks to second boundaries", () => {
    const t = startRest(T0, 10);
    expect(msToNextSecond(t, T0)).toBe(1000);
    expect(msToNextSecond(t, T0 + 250)).toBe(750);
    expect(msToNextSecond(t, T0 + 20_000)).toBe(1000);
  });

  it("formats clocks", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(75)).toBe("1:15");
    expect(formatClock(3725)).toBe("1:02:05");
    expect(formatClock(-4)).toBe("0:00");
  });
});
