import { describe, expect, it } from "vitest";
import type { ProteinEntry } from "../types";
import { parseDayKey } from "../units";
import { dayFractionElapsed, loggedAtFor, proteinPacing, proteinWeek } from "./pacing";

const at = (day: string, h: number, m = 0) => parseDayKey(day) + h * 3_600_000 + m * 60_000;

function entry(day: string, grams: number, over: Partial<ProteinEntry> = {}): ProteinEntry {
  return {
    id: `${day}-${grams}-${Math.random()}`,
    createdAt: 0,
    updatedAt: 0,
    deletedAt: null,
    day,
    loggedAt: at(day, 9),
    grams,
    ...over,
  };
}

describe("dayFractionElapsed", () => {
  it("runs from 07:00 to 21:00", () => {
    expect(dayFractionElapsed(at("2026-11-27", 6))).toBe(0);
    expect(dayFractionElapsed(at("2026-11-27", 14))).toBeCloseTo(0.5);
    expect(dayFractionElapsed(at("2026-11-27", 22))).toBe(1);
  });
});

describe("proteinPacing", () => {
  const noon = at("2026-11-27", 14); // half way: 80 g expected of 160
  it("is done at or over the target", () => {
    expect(proteinPacing(160, 160, noon)).toMatchObject({ state: "done", remainingG: 0 });
  });
  it("is early before the window", () => {
    expect(proteinPacing(0, 160, at("2026-11-27", 6)).state).toBe("early");
  });
  it("tolerates small gaps", () => {
    expect(proteinPacing(70, 160, noon).state).toBe("on_pace");
    expect(proteinPacing(100, 160, noon).state).toBe("ahead");
  });
  it("says how far behind", () => {
    const p = proteinPacing(30, 160, noon);
    expect(p.state).toBe("behind");
    expect(p.message).toContain("50 g");
    expect(p.remainingG).toBe(130);
  });
  it("suggests a small snack late in the day", () => {
    expect(proteinPacing(140, 160, at("2026-11-27", 22)).message).toContain("20 g");
  });
  it("handles a missing target", () => {
    expect(proteinPacing(50, 0, noon).message).toBe("");
  });
});

describe("proteinWeek", () => {
  it("summarises seven days ending on the given day", () => {
    const entries = [
      entry("2026-11-27", 100),
      entry("2026-11-27", 50),
      entry("2026-11-25", 140),
      entry("2026-11-21", 60),
      entry("2026-11-20", 500), // outside the window
      entry("2026-11-26", 99, { deletedAt: 5 }),
    ];
    const w = proteinWeek(entries, "2026-11-27", 160);
    expect(w.days.map((d) => d.day)).toEqual([
      "2026-11-21",
      "2026-11-22",
      "2026-11-23",
      "2026-11-24",
      "2026-11-25",
      "2026-11-26",
      "2026-11-27",
    ]);
    expect(w.days.at(-1)).toEqual({ day: "2026-11-27", grams: 150, hit: true });
    expect(w.daysHit).toBe(1); // 150 ≥ 144; 140 < 144
    expect(w.daysLogged).toBe(3);
    expect(w.averageG).toBe(117);
  });
  it("is empty without entries", () => {
    expect(proteinWeek([], "2026-11-27", 160)).toMatchObject({
      daysHit: 0,
      daysLogged: 0,
      averageG: null,
    });
  });
});

describe("loggedAtFor", () => {
  it("uses now for today and midday otherwise", () => {
    const now = at("2026-11-27", 8, 15);
    expect(loggedAtFor("2026-11-27", now)).toBe(now);
    expect(loggedAtFor("2026-11-25", now)).toBe(at("2026-11-25", 12));
  });
});
