import { describe, expect, it } from "vitest";
import type { BodyMetric, CardioSession, ProteinEntry, Workout } from "../types";
import { parseDayKey } from "../units";
import {
  bodyMetricsCsv,
  cardioCsv,
  csvField,
  csvText,
  proteinCsv,
  toCsv,
  workoutsCsv,
} from "./csv";

const at = (day: string, h: number, m = 0) => parseDayKey(day) + h * 3_600_000 + m * 60_000;
const meta = { createdAt: 0, updatedAt: 0, deletedAt: null };

function lines(csv: string): string[] {
  expect(csv.endsWith("\r\n")).toBe(true);
  return csv.slice(0, -2).split("\r\n");
}

describe("csv primitives", () => {
  it("quotes only when needed", () => {
    expect(csvField("plain")).toBe("plain");
    expect(csvField('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvField("two\nlines")).toBe('"two\nlines"');
    expect(csvField(null)).toBe("");
    expect(csvField(undefined)).toBe("");
    expect(csvField(0.1 + 0.2)).toBe("0.3");
    expect(csvField(Number.NaN)).toBe("");
    expect(csvField(true)).toBe("yes");
  });
  it("neutralises formulas in free text", () => {
    expect(csvText("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvText("-ish")).toBe("'-ish");
    expect(csvText("Shake")).toBe("Shake");
    expect(csvText(null)).toBeNull();
  });
  it("joins header and rows with CRLF", () => {
    expect(
      toCsv(
        ["a", "b"],
        [
          [1, "x"],
          [null, "y,z"],
        ],
      ),
    ).toBe('a,b\r\n1,x\r\n,"y,z"\r\n');
  });
});

describe("workoutsCsv", () => {
  const w: Workout = {
    ...meta,
    id: "w1",
    status: "completed",
    kind: "strength",
    name: "Upper A",
    startedAt: at("2026-11-20", 7, 5),
    endedAt: at("2026-11-20", 8),
    bodyMassKg: 80,
    warmupDone: true,
    exercises: [
      {
        id: "e1",
        exerciseId: "bench_press",
        target: { sets: 2, repMin: 5, repMax: 8, restS: 120 },
        sets: [
          { id: "s1", kind: "warmup", massKg: 40, reps: 5, completedAt: 1 },
          { id: "s2", kind: "working", massKg: 100, reps: 5, rir: 2, completedAt: 2 },
          { id: "s3", kind: "working", massKg: 100, reps: null, completedAt: null },
        ],
      },
    ],
  };
  it("writes one row per set in pounds", () => {
    const [header, ...rows] = lines(
      workoutsCsv([w, { ...w, id: "gone", deletedAt: 9 }], { mass: "lb", distance: "mi" }),
    );
    expect(header).toBe(
      "Date,Start time,Workout,Exercise,Set,Set type,Weight (lb),Reps,Duration (s),Distance (m),RIR,Completed,Workout notes",
    );
    expect(rows).toHaveLength(3);
    expect(rows[0]).toBe("2026-11-20,07:05,Upper A,Bench Press,1,Warm-up,88.2,5,,,,yes,");
    expect(rows[1]).toContain(",2,Working,220.5,5,,,2,yes,");
    expect(rows[2]).toContain(",3,Working,220.5,,,,,no,");
  });
  it("writes kilograms when asked", () => {
    const [header, row] = lines(workoutsCsv([w], { mass: "kg", distance: "km" }));
    expect(header).toContain("Weight (kg)");
    expect(row).toContain(",40,5,");
  });
});

describe("cardioCsv", () => {
  it("converts distance and duration and has no calories column", () => {
    const c: CardioSession = {
      ...meta,
      id: "c1",
      type: "run",
      protocol: "zone2",
      startedAt: at("2026-11-21", 18, 30),
      durationS: 2700,
      distanceM: 8046.72,
      avgHr: 138,
      calories: 600,
      source: "manual",
    };
    const [header, row] = lines(cardioCsv([c], { mass: "lb", distance: "mi" }));
    expect(header).toBe(
      "Date,Start time,Type,Protocol,Duration (min),Distance (mi),Avg heart rate (bpm),Max heart rate (bpm),Effort (RPE 1-10),Avg power (W),Source,Notes",
    );
    expect(header?.toLowerCase()).not.toContain("calor");
    expect(row).toBe("2026-11-21,18:30,Run,Zone 2,45,5,138,,,,manual,");
  });
});

describe("proteinCsv", () => {
  it("sorts by day and time and keeps labels safe", () => {
    const e = (
      id: string,
      day: string,
      h: number,
      grams: number,
      label?: string,
    ): ProteinEntry => ({
      ...meta,
      id,
      day,
      loggedAt: at(day, h),
      grams,
      label: label ?? null,
    });
    const [header, ...rows] = lines(
      proteinCsv([
        e("b", "2026-11-22", 8, 30, "Shake, vanilla"),
        e("a", "2026-11-21", 19, 42),
        e("c", "2026-11-22", 7, 20),
      ]),
    );
    expect(header).toBe("Date,Time,Protein (g),Label");
    expect(rows).toEqual([
      "2026-11-21,19:00,42,",
      "2026-11-22,07:00,20,",
      '2026-11-22,08:00,30,"Shake, vanilla"',
    ]);
  });
});

describe("bodyMetricsCsv", () => {
  it("shows weight and waist in the user's units", () => {
    const m = (id: string, kind: BodyMetric["kind"], value: number): BodyMetric => ({
      ...meta,
      id,
      day: "2026-11-23",
      kind,
      value,
      source: "manual",
    });
    const csv = bodyMetricsCsv(
      [m("1", "weight", 80), m("2", "waist", 86.36), m("3", "resting_hr", 52.4)],
      { mass: "lb", distance: "mi" },
    );
    const [header, ...rows] = lines(csv);
    expect(header).toBe("Date,Metric,Value,Unit,Source");
    expect(rows).toContain("2026-11-23,Weight,176.4,lb,manual");
    expect(rows).toContain("2026-11-23,Waist,34,in,manual");
    expect(rows).toContain("2026-11-23,Resting heart rate,52,bpm,manual");
    expect(lines(bodyMetricsCsv([m("1", "weight", 80)], { mass: "kg", distance: "km" }))[1]).toBe(
      "2026-11-23,Weight,80,kg,manual",
    );
  });
});
