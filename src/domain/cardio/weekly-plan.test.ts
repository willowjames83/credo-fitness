import { describe, expect, it } from "vitest";
import { at, cardio } from "../testing/fixtures";
import { hardSessionZone2Minutes, weeklyCardioPlan } from "./weekly-plan";

const MAX = 180;
// Monday 23 November 2026 … Sunday 29 November 2026.
const MONDAY = at(2026, 11, 23, 8);
const FRIDAY = at(2026, 11, 27, 8);
const SUNDAY = at(2026, 11, 29, 8);

const plan = (
  sessions: Parameters<typeof weeklyCardioPlan>[0],
  asOf: number,
  targetMinutes = 150,
) => weeklyCardioPlan(sessions, { asOf, maxHr: MAX, targetMinutes });

describe("weeklyCardioPlan", () => {
  it("a 4×4 contributes its zone 2+ time", () => {
    expect(hardSessionZone2Minutes()).toBe(38);
  });

  it("plans a whole week from nothing", () => {
    const p = plan([], MONDAY);
    expect(p.zone2Minutes).toBe(0);
    expect(p.remainingMinutes).toBe(150);
    expect(p.daysLeft).toBe(7);
    expect(p.suggestions).toEqual([
      { protocol: "zone2", count: 3, minutes: 45 },
      { protocol: "norwegian_4x4", count: 1, minutes: 43 },
    ]);
    expect(p.headline).toBe("Three 45-minute Zone 2 sessions and one Norwegian 4×4 this week.");
    expect(p.status).toBe("on_track");
  });

  it("says 'more' once the week has started", () => {
    const p = plan([cardio(at(2026, 11, 23, 18), { durationS: 45 * 60 })], FRIDAY);
    expect(p.zone2Minutes).toBe(45);
    expect(p.sessions).toBe(1);
    // 105 left − 38 from a 4×4 = 67 → two 45-minute sessions.
    expect(p.headline).toBe("Two more 45-minute Zone 2 sessions and one Norwegian 4×4 this week.");
    expect(p.status).toBe("behind");
  });

  it("drops the 4×4 once one is done", () => {
    const p = plan(
      [
        cardio(at(2026, 11, 23, 18), { durationS: 50 * 60 }),
        cardio(at(2026, 11, 25, 18), { protocol: "norwegian_4x4", durationS: 43 * 60 }),
      ],
      FRIDAY,
    );
    expect(p.hardSessions).toBe(1);
    expect(p.suggestions.map((s) => s.protocol)).toEqual(["zone2"]);
    expect(p.headline).toMatch(/^Two more 45-minute Zone 2 sessions this week\.$/);
  });

  it("suggests a short session for a small gap", () => {
    const p = plan(
      [
        cardio(at(2026, 11, 23, 18), { durationS: 70 * 60 }),
        cardio(at(2026, 11, 24, 18), {
          protocol: "intervals",
          durationS: 40 * 60,
          zoneSeconds: [0, 2400, 0, 0, 0],
        }),
        cardio(at(2026, 11, 25, 18), { durationS: 25 * 60 }),
      ],
      FRIDAY,
    );
    expect(p.remainingMinutes).toBe(15);
    expect(p.headline).toBe("One more 20-minute Zone 2 session this week.");
  });

  it("lengthens sessions when few days are left", () => {
    const p = plan([], SUNDAY);
    expect(p.daysLeft).toBe(1);
    expect(p.suggestions).toEqual([{ protocol: "zone2", count: 1, minutes: 90 }]);
  });

  it("celebrates a finished week", () => {
    const done = plan(
      [
        cardio(at(2026, 11, 23, 18), { durationS: 120 * 60 }),
        cardio(at(2026, 11, 24, 18), { protocol: "norwegian_4x4", durationS: 43 * 60 }),
      ],
      FRIDAY,
    );
    expect(done.status).toBe("done");
    expect(done.suggestions).toEqual([]);
    expect(done.headline).toMatch(/^Target reached/);

    const noHard = plan([cardio(at(2026, 11, 23, 18), { durationS: 160 * 60 })], FRIDAY);
    expect(noHard.headline).toBe(
      "Zone 2 target reached. Add one Norwegian 4×4 to round off the week.",
    );
  });

  it("ignores last week's sessions and deleted ones", () => {
    const p = plan(
      [
        cardio(at(2026, 11, 20, 18), { durationS: 120 * 60 }),
        cardio(at(2026, 11, 24, 18), { durationS: 120 * 60, deletedAt: at(2026, 11, 24, 19) }),
      ],
      FRIDAY,
    );
    expect(p.zone2Minutes).toBe(0);
    expect(p.sessions).toBe(0);
  });

  it("uses the user's target", () => {
    expect(plan([], MONDAY, 90).suggestions[0]).toEqual({
      protocol: "zone2",
      count: 2,
      minutes: 45,
    });
  });
});
