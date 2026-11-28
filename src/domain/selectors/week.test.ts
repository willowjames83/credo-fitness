import { describe, expect, it } from "vitest";
import { at, emptyData, preferences, profile, workout } from "../testing/fixtures";
import type { Program } from "../types";
import { weekSessionsPlan } from "./week";

const NOW = at(2026, 3, 5, 20); // Thursday
const day = (id: string, exerciseId: string) => ({ id, label: id.toUpperCase(), focus: ["chest" as const], exercises: [{ exerciseId, sets: 4, repMin: 8, repMax: 12, restS: 90 }] });
const program: Program = {
  id: "p",
  createdAt: 0,
  updatedAt: 0,
  name: "P",
  summary: "P",
  source: "custom",
  goal: "build_muscle",
  difficulty: "intermediate",
  daysPerWeek: 3,
  progression: "double",
  blockWeeks: 6,
  days: [day("a", "bench_press"), day("b", "barbell_row"), day("c", "back_squat")],
};
const state = (nextDayIndex: number) => ({ id: "me", createdAt: 0, updatedAt: 0, activeProgramId: "p", startedAt: 0, week: 1, nextDayIndex });
const base = { profile: profile(), preferences: preferences(), programs: [program] };
const lift = (when: number) => workout(when, [{ id: "bench_press", sets: [[80, 8], [80, 8]] }], { programId: "p", name: "A" });

describe("weekSessionsPlan", () => {
  it("with nothing done: every plan day of the week, the first one next", () => {
    const r = weekSessionsPlan(emptyData({ ...base, programState: state(0) }), at(2026, 3, 2, 8));
    expect(r.done).toEqual([]);
    expect(r.upcoming.map((u) => [u.label, u.status])).toEqual([["A", "next"], ["B", "later"], ["C", "later"]]);
    expect(r.upcoming[0]).toMatchObject({ exercises: 1, sets: 4, focus: ["chest"], programId: "p", dayIndex: 0 });
    expect(r).toMatchObject({ planned: 3, weekComplete: false });
  });

  it("mid-week: what is done, then what is left from the plan's next day", () => {
    const data = emptyData({ ...base, programState: state(1), workouts: [lift(at(2026, 3, 2, 9)), lift(at(2026, 2, 27, 9))] });
    const r = weekSessionsPlan(data, NOW);
    // Last week's session is not this week's.
    expect(r.done).toHaveLength(1);
    expect(r.done[0]).toMatchObject({ status: "done", name: "A", exercises: 1, workingSets: 2, durationS: 3600 });
    expect(r.upcoming.map((u) => [u.label, u.status])).toEqual([["B", "next"], ["C", "later"]]);
  });

  it("with the week done: only the next session, flagged as next week's", () => {
    const data = emptyData({ ...base, programState: state(0), workouts: [lift(at(2026, 3, 2, 9)), lift(at(2026, 3, 3, 9)), lift(at(2026, 3, 4, 9))] });
    const r = weekSessionsPlan(data, NOW);
    expect(r.done).toHaveLength(3);
    expect(r.weekComplete).toBe(true);
    expect(r.upcoming.map((u) => [u.label, u.status])).toEqual([["A", "next"]]);
  });

  it("never promises more sessions than days left in the week", () => {
    // Sunday morning, nothing done: one day left, so one session.
    const r = weekSessionsPlan(emptyData({ ...base, programState: state(2) }), at(2026, 3, 8, 9));
    expect(r.upcoming.map((u) => u.label)).toEqual(["C"]);
    expect(r.weekComplete).toBe(false);
  });

  it("without a program: just what was done", () => {
    const r = weekSessionsPlan(emptyData({ profile: profile(), preferences: preferences({ daysPerWeek: 4 }), workouts: [lift(at(2026, 3, 2, 9))] }), NOW);
    expect(r.done).toHaveLength(1);
    expect(r.upcoming).toEqual([]);
    expect(r.planned).toBe(4);
  });
});
