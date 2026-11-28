import { describe, expect, it } from "vitest";
import {
  addMonths,
  startOfMonth,
  addDays,
  addDaysToKey,
  ageFrom,
  cmToFtIn,
  dayKey,
  defaultBarKg,
  displayIncrement,
  displayMassValue,
  endOfIsoWeek,
  formatDistance,
  formatDuration,
  formatMass,
  formatPace,
  formatSplit500,
  fromDisplayDistance,
  fromDisplayMass,
  ftInToCm,
  isoWeek,
  isoWeekKey,
  kgToLb,
  lbToKg,
  miToM,
  mToMi,
  parseDayKey,
  platesFor,
  roundLoadKg,
  roundTo,
  roundToIncrement,
  startOfIsoWeek,
  toDisplayDistance,
  toDisplayMass,
  weeksBetween,
} from "./units";

const barbell = { equipment: ["barbell" as const], incrementKg: 2.5 };
const dumbbell = { equipment: ["dumbbell" as const], incrementKg: 2 };

describe("mass conversion", () => {
  it("converts kg and lb exactly", () => {
    expect(lbToKg(1)).toBeCloseTo(0.45359237, 10);
    expect(kgToLb(100)).toBeCloseTo(220.462, 3);
  });

  it("225 lb survives kg storage and displays as 225", () => {
    const stored = fromDisplayMass(225, "lb");
    expect(stored).toBeCloseTo(102.058, 3);
    expect(displayMassValue(stored, "lb")).toBe(225);
    expect(formatMass(stored, "lb")).toBe("225 lb");
  });

  it("round-trips every whole lb value from 1 to 1000", () => {
    for (let lb = 1; lb <= 1000; lb++) {
      expect(displayMassValue(fromDisplayMass(lb, "lb"), "lb")).toBe(lb);
    }
  });

  it("round-trips 2.5 kg steps", () => {
    for (let kg = 0; kg <= 300; kg += 2.5) {
      expect(displayMassValue(fromDisplayMass(kg, "kg"), "kg")).toBe(kg);
    }
  });

  it("kg display is the identity", () => {
    expect(toDisplayMass(80, "kg")).toBe(80);
    expect(formatMass(102.5, "kg")).toBe("102.5 kg");
    expect(formatMass(100, "kg", { withUnit: false })).toBe("100");
  });
});

describe("distance and height", () => {
  it("converts miles and km", () => {
    expect(miToM(1)).toBeCloseTo(1609.344, 6);
    expect(mToMi(5000)).toBeCloseTo(3.10686, 4);
    expect(toDisplayDistance(5000, "km")).toBe(5);
    expect(fromDisplayDistance(3.1, "mi")).toBeCloseTo(4988.97, 1);
    expect(formatDistance(5000, "km")).toBe("5.00 km");
    expect(formatDistance(21097.5, "km")).toBe("21.1 km");
  });

  it("converts cm to ft/in and back", () => {
    expect(cmToFtIn(180)).toEqual({ ft: 5, in: 11 });
    expect(cmToFtIn(182.88)).toEqual({ ft: 6, in: 0 });
    expect(ftInToCm(5, 11)).toBeCloseTo(180.34, 2);
    // 5'11" → cm → ft/in survives.
    expect(cmToFtIn(ftInToCm(5, 11))).toEqual({ ft: 5, in: 11 });
  });
});

describe("rounding", () => {
  it("rounds to increments", () => {
    expect(roundToIncrement(101.2, 2.5)).toBe(100);
    expect(roundToIncrement(101.3, 2.5)).toBe(102.5);
    expect(roundToIncrement(101.3, 2.5, "down")).toBe(100);
    expect(roundToIncrement(100.1, 2.5, "up")).toBe(102.5);
    expect(roundToIncrement(100, 2.5, "up")).toBe(100);
    expect(roundToIncrement(7, 0)).toBe(7);
    expect(roundTo(1.005, 2)).toBe(1.01);
  });

  it("rounds barbell loads to 5 lb / 2.5 kg in the display unit", () => {
    const kg = roundLoadKg(lbToKg(227), barbell, "lb");
    expect(displayMassValue(kg, "lb")).toBe(225);
    expect(roundLoadKg(101.4, barbell, "kg")).toBe(102.5);
    expect(roundLoadKg(0, barbell, "kg")).toBe(0);
  });

  it("rounds other loads to the exercise increment", () => {
    expect(roundLoadKg(23.1, dumbbell, "kg")).toBe(24);
    expect(displayIncrement(dumbbell, "lb")).toBe(5);
    expect(displayMassValue(roundLoadKg(lbToKg(52), dumbbell, "lb"), "lb")).toBe(50);
    expect(displayIncrement({ equipment: ["machine"], incrementKg: 5 }, "lb")).toBe(10);
    expect(displayIncrement({ equipment: ["cable"], incrementKg: 1 }, "lb")).toBe(2.5);
  });
});

describe("plate calculator", () => {
  it("loads 225 lb as two 45s per side", () => {
    const r = platesFor(lbToKg(225), "lb");
    expect(r.bar).toBe(45);
    expect(r.perSide).toEqual([{ plate: 45, count: 2 }]);
    expect(r.total).toBe(225);
    expect(r.remainder).toBe(0);
  });

  it("loads 102.5 kg on a 20 kg bar", () => {
    const r = platesFor(102.5, "kg");
    expect(r.perSide).toEqual([
      { plate: 25, count: 1 },
      { plate: 15, count: 1 },
      { plate: 1.25, count: 1 },
    ]);
    expect(r.total).toBe(102.5);
  });

  it("reports a remainder when a total cannot be loaded", () => {
    const r = platesFor(lbToKg(228), "lb");
    expect(r.total).toBe(225);
    expect(r.remainder).toBe(3);
  });

  it("returns an empty bar below bar weight and supports custom bars", () => {
    expect(platesFor(10, "kg").perSide).toEqual([]);
    expect(platesFor(10, "kg").total).toBe(20);
    const r = platesFor(35, "kg", 15);
    expect(r.bar).toBe(15);
    expect(r.perSide).toEqual([{ plate: 10, count: 1 }]);
    expect(defaultBarKg("lb")).toBeCloseTo(20.41, 2);
  });
});

describe("duration and pace", () => {
  it("formats durations", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(65)).toBe("1:05");
    expect(formatDuration(3723)).toBe("1:02:03");
    expect(formatDuration(-5)).toBe("0:00");
  });

  it("formats pace and splits", () => {
    expect(formatPace(1650, 5000, "km")).toBe("5:30 /km");
    expect(formatPace(600, 0, "km")).toBeNull();
    expect(formatPace(480, miToM(1), "mi")).toBe("8:00 /mi");
    expect(formatSplit500(224, 1000)).toBe("1:52 /500m");
    expect(formatSplit500(224, 0)).toBeNull();
  });
});

describe("calendar", () => {
  it("computes age from birth year", () => {
    expect(ageFrom(1986, new Date(2026, 10, 27).getTime())).toBe(40);
  });

  it("makes local day keys and parses them back", () => {
    const ts = new Date(2026, 0, 5, 23, 59).getTime();
    expect(dayKey(ts)).toBe("2026-01-05");
    expect(parseDayKey("2026-01-05")).toBe(new Date(2026, 0, 5).getTime());
    expect(addDaysToKey("2026-02-28", 1)).toBe("2026-03-01");
    expect(dayKey(addDays(ts, -5))).toBe("2025-12-31");
  });

  it("finds ISO weeks (Monday start)", () => {
    // Thursday 2026-11-26
    const thu = new Date(2026, 10, 26, 12).getTime();
    expect(startOfIsoWeek(thu)).toBe(new Date(2026, 10, 23).getTime());
    expect(endOfIsoWeek(thu)).toBe(new Date(2026, 10, 30).getTime() - 1);
    expect(isoWeekKey(thu)).toBe("2026-W48");
    // Sunday belongs to the week that started on Monday.
    expect(startOfIsoWeek(new Date(2026, 10, 29, 20).getTime())).toBe(new Date(2026, 10, 23).getTime());
  });

  it("handles ISO week-year edges", () => {
    expect(isoWeek(new Date(2021, 0, 3).getTime())).toEqual({ year: 2020, week: 53 });
    expect(isoWeek(new Date(2024, 11, 30).getTime())).toEqual({ year: 2025, week: 1 });
    expect(isoWeek(new Date(2026, 0, 1).getTime())).toEqual({ year: 2026, week: 1 });
  });

  it("counts weeks between timestamps", () => {
    const a = new Date(2026, 0, 7).getTime();
    expect(weeksBetween(a, new Date(2026, 2, 4).getTime())).toBe(8);
    expect(weeksBetween(a, a)).toBe(0);
  });
});

describe("startOfMonth / addMonths", () => {
  it("snaps to local midnight on the 1st and steps whole calendar months", () => {
    const mid = new Date(2026, 10, 28, 15, 30).getTime();
    expect(startOfMonth(mid)).toBe(new Date(2026, 10, 1).getTime());
    expect(addMonths(mid, 1)).toBe(new Date(2026, 11, 1).getTime());
    expect(addMonths(mid, 2)).toBe(new Date(2027, 0, 1).getTime());
    expect(addMonths(mid, -11)).toBe(new Date(2025, 11, 1).getTime());
  });
});
