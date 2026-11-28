import { describe, expect, it } from "vitest";
import type { ExerciseOutcome, LastSession, PersonalRecord, ProgressionInsight } from "@/domain";
import { lastSessionLine, liftNoteRows, nextTimeLine } from "./lists";

const last = (over: Partial<LastSession> = {}): LastSession => ({
  workoutId: "w",
  name: "Full Body A",
  at: 0,
  sets: 18,
  isDeload: false,
  records: [],
  ...over,
});
const record = (over: Partial<PersonalRecord>): PersonalRecord => ({
  exerciseId: "back_squat",
  workoutId: "w",
  achievedAt: 0,
  e1rmKg: 120,
  previousE1rmKg: 115,
  set: { massKg: 100, reps: 6 },
  ...over,
});
const insight = (
  kind: ProgressionInsight["kind"],
  exerciseId: string,
  title: string,
): ProgressionInsight => ({
  kind,
  exerciseId,
  title,
  detail: "",
});

describe("lastSessionLine", () => {
  it("leads with the records the session set, the biggest first, in the lifter's unit", () => {
    const line = lastSessionLine(
      last({ records: [record({}), record({ exerciseId: "bench_press" })] }),
      "lb",
    );
    expect(line).toBe("2 records · Back Squat 265 lb");
  });

  it("reads a set record as its set", () => {
    const line = lastSessionLine(
      last({
        records: [
          record({
            exerciseId: "hammer_curl",
            kind: "reps",
            previousReps: 10,
            set: { massKg: 14, reps: 12 },
          }),
        ],
      }),
      "kg",
    );
    expect(line).toBe("1 record · Hammer Curl 14 kg / hand × 12");
  });

  it("without records, says its size and whether it was a deload", () => {
    expect(lastSessionLine(last(), "kg")).toBe("18 sets");
    expect(lastSessionLine(last({ isDeload: true, sets: 9 }), "kg")).toBe("9 sets · deload");
  });
});

describe("nextTimeLine", () => {
  const step = (exerciseId: string, next: ExerciseOutcome["next"]): ExerciseOutcome => ({
    workoutExerciseId: exerciseId,
    exerciseId,
    tracking: "weight_reps",
    role: "main",
    sets: 3,
    best: { id: "s", kind: "working", massKg: 60, reps: 8, completedAt: 0 },
    e1rmKg: 76,
    targets: { hit: 3, total: 3 },
    vsLast: null,
    next,
    record: null,
  });

  it("names the first step as the summary does and counts the rest", () => {
    expect(nextTimeLine([step("bench_press", { metric: "load", from: 80, to: 85 })], [], "kg")).toBe("Bench Press +5 → 85 kg");
    expect(
      nextTimeLine(
        [step("bench_press", { metric: "load", from: 80, to: 85 }), step("back_squat", { metric: "reps", from: 8, to: 9 })],
        [insight("increase", "rdl", "Up to 100 kg")],
        "kg",
      ),
    ).toBe("2 lifts go up · Bench Press +5 → 85 kg");
  });

  it("falls back to a stalled lift, then to nothing", () => {
    expect(nextTimeLine([], [insight("deload", "back_squat", "Load reset to 90 kg")], "kg")).toBe("Back Squat: load reset to 90 kg");
    expect(nextTimeLine([], [insight("pr", "rdl", "New")], "kg")).toBeNull();
  });

  it("lists one row per lift in one wording, a record marked on its row", () => {
    const rows = liftNoteRows(
      [
        step("hammer_curl", { metric: "reps", from: 11, to: 12 }),
        step("bench_press", { metric: "reps", from: 30, to: 34, total: true }),
        step("back_squat", { metric: "load", from: 60, to: 62.5 }),
      ],
      [
        insight("pr", "hammer_curl", "Rep record: 14 kg × 11"),
        insight("increase", "hammer_curl", "+1 rep a set"),
        insight("increase", "rdl", "+2.5 kg"),
        insight("deload", "landmine_row", "Load reset to 30 kg"),
      ],
      "kg",
    );
    expect(rows.map((r) => [r.exerciseId, r.line, r.record])).toEqual([
      ["hammer_curl", "+1 rep a set", true],
      ["bench_press", "+4 reps", false],
      ["back_squat", "+2.5 → 62.5 kg", false],
      ["rdl", "+2.5 kg", false],
      ["landmine_row", "Load reset to 30 kg", false],
    ]);
  });
});
