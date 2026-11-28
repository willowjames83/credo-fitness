import { describe, expect, it } from "vitest";
import { at, DAY, emptyData, workout } from "../testing/fixtures";
import type { ProgressionInsight } from "../types";
import { lastStrengthSession, nextUp } from "./momentum";

const t0 = at(2026, 3, 2, 10);

describe("lastStrengthSession", () => {
  it("is null with nothing logged", () => {
    expect(lastStrengthSession(emptyData(), t0)).toBeNull();
  });

  it("returns the latest completed session with its records, biggest gain first", () => {
    const ws = [
      workout(t0, [
        { id: "bench_press", sets: [[80, 5]] },
        { id: "back_squat", sets: [[100, 5]] },
      ]),
      workout(t0 + 2 * DAY, [
        { id: "bench_press", sets: [[82.5, 5], [82.5, 5]] },
        { id: "back_squat", sets: [[110, 5]] },
      ]),
      workout(t0 + 4 * DAY, [{ id: "bench_press", sets: [[200, 5]] }], { status: "active" }),
    ];
    const last = lastStrengthSession(emptyData({ workouts: ws }), t0 + 5 * DAY)!;
    expect(last.workoutId).toBe(ws[1]!.id);
    expect(last.sets).toBe(3);
    // Squat +10% before bench +3%.
    expect(last.records.map((r) => r.exerciseId)).toEqual(["back_squat", "bench_press"]);
  });

  it("has no records on a first session (a baseline) and ignores deleted sessions", () => {
    const first = workout(t0, [{ id: "bench_press", sets: [[80, 5]] }]);
    const deleted = workout(t0 + DAY, [{ id: "bench_press", sets: [[90, 5]] }], { deletedAt: t0 + DAY });
    const last = lastStrengthSession(emptyData({ workouts: [first, deleted] }), t0 + 2 * DAY)!;
    expect(last.workoutId).toBe(first.id);
    expect(last.records).toEqual([]);
  });
});

describe("nextUp", () => {
  it("splits increases from stalls", () => {
    const i = (kind: ProgressionInsight["kind"], exerciseId: string): ProgressionInsight => ({ kind, exerciseId, title: "", detail: "" });
    const out = nextUp([i("pr", "a"), i("increase", "b"), i("deload", "c"), i("plateau", "d"), i("milestone", "e")]);
    expect(out.increases.map((x) => x.exerciseId)).toEqual(["b"]);
    expect(out.stalls.map((x) => x.exerciseId)).toEqual(["c", "d"]);
  });
});
