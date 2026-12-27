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
const plan = (r: ReturnType<typeof weekSessionsPlan>) => r.upcoming.map((u) => [u.label, u.status, u.thisWeek ? "this week" : "next week"]);
const lift = (when: number) => workout(when, [{ id: "bench_press", sets: [[80, 8], [80, 8]] }], { programId: "p", name: "A" });

describe("weekSessionsPlan", () => {
  it("with nothing done: every plan day of the week, the first one next", () => {
    const r = weekSessionsPlan(emptyData({ ...base, programState: state(0) }), at(2026, 3, 2, 8));
    expect(r.done).toEqual([]);
    expect(plan(r)).toEqual([["A", "next", "this week"], ["B", "later", "this week"], ["C", "later", "this week"]]);
    expect(r.upcoming[0]).toMatchObject({ exercises: 1, sets: 4, focus: ["chest"], programId: "p", dayIndex: 0 });
    expect(r).toMatchObject({ planned: 3, weekComplete: false });
  });

  it("mid-week: what is done, what is left from the plan's next day, then next week's", () => {
    const data = emptyData({ ...base, programState: state(1), workouts: [lift(at(2026, 3, 2, 9)), lift(at(2026, 2, 27, 9))] });
    const r = weekSessionsPlan(data, NOW);
    // Last week's session is not this week's.
    expect(r.done).toHaveLength(1);
    expect(r.done[0]).toMatchObject({ status: "done", name: "A", exercises: 1, workingSets: 2, durationS: 3600 });
    expect(plan(r)).toEqual([["B", "next", "this week"], ["C", "later", "this week"], ["A", "later", "next week"]]);
  });

  it("with the week done: every coming session is next week's", () => {
    const data = emptyData({ ...base, programState: state(0), workouts: [lift(at(2026, 3, 2, 9)), lift(at(2026, 3, 3, 9)), lift(at(2026, 3, 4, 9))] });
    const r = weekSessionsPlan(data, NOW);
    expect(r.done).toHaveLength(3);
    expect(r.weekComplete).toBe(true);
    expect(plan(r)).toEqual([["A", "next", "next week"], ["B", "later", "next week"], ["C", "later", "next week"]]);
  });

  it("never promises more sessions this week than days left in it; the rest are next week's", () => {
    // Sunday morning, nothing done: one day left, so one session this week.
    const r = weekSessionsPlan(emptyData({ ...base, programState: state(2) }), at(2026, 3, 8, 9));
    expect(plan(r)).toEqual([["C", "next", "this week"], ["A", "later", "next week"], ["B", "later", "next week"]]);
    expect(r.weekComplete).toBe(false);
  });

  it("looks no further than next week when the plan has more days than a week holds", () => {
    const long: Program = { ...program, daysPerWeek: 1, days: [...program.days, day("d", "deadlift")] };
    const r = weekSessionsPlan(emptyData({ ...base, programs: [long], programState: state(3) }), at(2026, 3, 2, 8));
    expect(plan(r)).toEqual([["D", "next", "this week"], ["A", "later", "next week"]]);
  });

  it("without a program: just what was done", () => {
    const r = weekSessionsPlan(emptyData({ profile: profile(), preferences: preferences({ daysPerWeek: 4 }), workouts: [lift(at(2026, 3, 2, 9))] }), NOW);
    expect(r.done).toHaveLength(1);
    expect(r.upcoming).toEqual([]);
    expect(r.planned).toBe(4);
  });
});
