import { describe, expect, it } from "vitest";
import type { LastSession, PersonalRecord, ProgressionInsight } from "@/domain";
import { lastSessionLine, nextTimeLine } from "./lists";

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

  it("reads a rep record as reps", () => {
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
    expect(line).toBe("1 record · Hammer Curl 12 reps");
  });

  it("without records, says its size and whether it was a deload", () => {
    expect(lastSessionLine(last(), "kg")).toBe("18 sets");
    expect(lastSessionLine(last({ isDeload: true, sets: 9 }), "kg")).toBe("9 sets · deload");
  });
});

describe("nextTimeLine", () => {
  it("names the first increase and counts the rest", () => {
    expect(nextTimeLine([insight("increase", "bench_press", "Up to 85 kg")])).toBe(
      "Bench Press up to 85 kg",
    );
    expect(
      nextTimeLine([
        insight("pr", "rdl", "New"),
        insight("increase", "bench_press", "Up to 85 kg"),
        insight("increase", "back_squat", "Up to 110 kg"),
      ]),
    ).toBe("2 lifts go up · Bench Press up to 85 kg");
  });

  it("falls back to a stalled lift, then to nothing", () => {
    expect(nextTimeLine([insight("deload", "back_squat", "Load reset to 90 kg")])).toBe(
      "Back Squat: load reset to 90 kg",
    );
    expect(nextTimeLine([insight("pr", "rdl", "New")])).toBeNull();
  });
});
