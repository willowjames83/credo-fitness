import { describe, expect, it } from "vitest";
import { at, emptyData, profile, workout } from "../testing/fixtures";
import {
  SHARE_CODE_ALPHABET,
  SHARE_CODE_LENGTH,
  isShareCode,
  programFromSnapshot,
  programShareSnapshot,
  shareCodeFrom,
  workoutShareSnapshot,
} from "./share";
import { heavyUser } from "./testing";

describe("workoutShareSnapshot", () => {
  it("summarises a workout with its PRs, in the sharer's units", () => {
    const data = heavyUser();
    const last = [...data.workouts].sort((a, b) => b.startedAt - a.startedAt)[0]!;
    const snap = workoutShareSnapshot(last, data);
    expect(snap.kind).toBe("workout");
    expect(snap.durationS).toBe(3600);
    expect(snap.exercises.map((e) => e.name)).toContain("Bench Press");
    expect(snap.prCount).toBe(snap.prs.length);
    expect(snap.prCount).toBeGreaterThan(0);
    expect(snap.exercises.find((e) => e.name === "Bench Press")?.pr).toBe(true);
    expect(snap.units.mass).toBe("lb");
    expect(snap.volumeKg).toBeGreaterThan(1000);
    // Self-contained: no ids pointing back into private data.
    expect(JSON.stringify(snap)).not.toContain(last.id);
  });

  it("skips skipped and unlogged exercises", () => {
    const w = workout(at(2026, 11, 1), [
      { id: "bench_press", sets: [[60, 5]] },
      { id: "back_squat", sets: [] },
    ]);
    w.exercises[0]!.skipped = true;
    const snap = workoutShareSnapshot(w, emptyData({ profile: profile(), workouts: [w] }));
    expect(snap.exercises).toEqual([]);
    expect(snap.sets).toBe(0);
  });
});

describe("program snapshots", () => {
  it("round-trips into an importable custom program", () => {
    const original = heavyUser().programs[0]!;
    const snap = programShareSnapshot(original, { mass: "kg", distance: "km" });
    expect(snap.days).toHaveLength(original.days.length);
    expect(snap.days[0]!.exercises[0]!.name).toBeTruthy();
    const copy = programFromSnapshot(snap, { id: "copy", now: 5 });
    expect(copy.id).toBe("copy");
    expect(copy.source).toBe("custom");
    expect(copy.daysPerWeek).toBe(original.days.length);
    expect(copy.days.map((d) => d.exercises.map((e) => e.exerciseId))).toEqual(
      original.days.map((d) => d.exercises.map((e) => e.exerciseId)),
    );
    expect(copy.days[0]!.id).toBe("copy-d1");
  });

  it("leaves custom exercises out and counts them", () => {
    const original = heavyUser().programs[0]!;
    original.days[0]!.exercises.push({ exerciseId: "a1b2c3d4-custom", sets: 3, repMin: 8, repMax: 10, restS: 60 });
    const snap = programShareSnapshot(original);
    expect(snap.omittedExercises).toBe(1);
    expect(JSON.stringify(snap)).not.toContain("a1b2c3d4-custom");
  });
});

describe("share codes", () => {
  it("are fixed-length, from the safe alphabet", () => {
    const random = (b: Uint8Array) => crypto.getRandomValues(b);
    const codes = new Set(Array.from({ length: 500 }, () => shareCodeFrom(random)));
    expect(codes.size).toBe(500);
    for (const c of codes) {
      expect(c).toHaveLength(SHARE_CODE_LENGTH);
      expect(isShareCode(c)).toBe(true);
      expect(c).not.toMatch(/[01OIl]/);
    }
  });

  it("reject bytes that would bias the distribution", () => {
    // 255 is above the rejection limit for a 56-symbol alphabet; 0 maps to the first symbol.
    let call = 0;
    const code = shareCodeFrom((b) => {
      b.fill(call++ === 0 ? 255 : 0);
      return b;
    });
    expect(code).toBe(SHARE_CODE_ALPHABET[0]!.repeat(SHARE_CODE_LENGTH));
  });

  it("validates format", () => {
    expect(isShareCode("abc")).toBe(false);
    expect(isShareCode("../../etc/pass")).toBe(false);
    expect(isShareCode("2".repeat(SHARE_CODE_LENGTH))).toBe(true);
  });
});
