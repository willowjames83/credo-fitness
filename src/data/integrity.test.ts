/**
 * Every record the product writes must validate against `schemas.ts` (the same validators the
 * import, the sync server and the MCP tools use): the demo seed (8 weeks and a year), and the data
 * a scripted stretch of real use produces through the engine — the owner's plan (full body,
 * 3 days, hypertrophy, 7–12, mostly supersets) with run-down days, easy and missed sets, a swap
 * and a deload, then a three-week layoff and the return.
 */
import { describe, expect, it } from "vitest";
import { ALL_EQUIPMENT, applyReadiness, buildWorkout, nextSession, swapExercise, alternativesFor, getExercise, type UserData } from "@/domain";
import { runSimulation } from "@/domain/engine/simulate";
import { preferences, profile } from "@/domain/testing/fixtures";
import { COLLECTION_NAMES } from "@/domain/types";
import { buildDemoData } from "./dev-seed";
import { validateRecord } from "./schemas";

function invalid(data: UserData): string[] {
  const out: string[] = [];
  for (const c of COLLECTION_NAMES) {
    const v = (data as unknown as Record<string, unknown>)[c];
    const records = Array.isArray(v) ? v : v == null ? [] : [v];
    records.forEach((r, i) => {
      const res = validateRecord(c, r, i);
      if (!res.ok) out.push(`${c}[${i}] ${res.issue.id}: ${res.issue.path.join(".")} ${res.issue.message}`);
    });
  }
  return out;
}

const NOW = new Date(2026, 10, 29, 20).getTime();

describe("stored records validate", () => {
  it("the demo seed, eight weeks and a year", () => {
    expect(invalid(buildDemoData(NOW))).toEqual([]);
    expect(invalid(buildDemoData(NOW, 52))).toEqual([]);
  });

  it("a scripted stretch of use: the owner's plan, run-down days, swaps, a deload, a layoff and the return", () => {
    const start = new Date(2026, 0, 5, 7).getTime();
    const r = runSimulation({
      profile: profile({ goal: "build_muscle", experience: "intermediate" }),
      preferences: preferences({ daysPerWeek: 3, sessionMinutes: 60, split: "full_body", emphasis: "hypertrophy", repRange: "7-12", supersetStyle: "mostly", enableSupersets: true }),
      equipment: ALL_EQUIPMENT,
      start,
      weeks: 8,
      lifter: { readiness: (week) => (week === 3 ? "low" : "normal") },
    });
    expect(r.sessions.some((s) => s.workout.isDeload)).toBe(true);
    expect(invalid(r.data)).toEqual([]);

    // Three weeks away, then the next session built, eased and with one exercise swapped.
    const back = start + (8 * 7 + 21) * 86_400_000;
    const next = nextSession(r.data, back)!;
    expect(next.layoff.tier).not.toBe("none");
    let n = 0;
    const newId = () => `qa-${++n}`;
    let w = buildWorkout(r.data, { programDay: next.day, program: next.program, now: back, newId });
    w = applyReadiness(w, "low", { data: r.data, now: back });
    const target = w.exercises.find((e) => e.role === "accessory") ?? w.exercises.at(-1)!;
    const alt = alternativesFor(getExercise(target.exerciseId)!, { equipment: ALL_EQUIPMENT, exclude: w.exercises.map((e) => e.exerciseId), limit: 1 })[0];
    if (alt) w = swapExercise(w, target.id, alt.id, { data: r.data, now: back, newId });
    expect(invalid({ ...r.data, workouts: [...r.data.workouts, w] })).toEqual([]);
  });
});
