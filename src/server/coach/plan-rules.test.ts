import { describe, expect, it } from "vitest";
import { EQUIPMENT_PRESETS, auditProgram, isMetcon } from "@/domain";
import { planCatalogue } from "@/domain/coach";
import { createFakeProvider } from "../ai/fake";
import { generatePlan } from "./plan";
import { aiPlanIssues, planOutputSchema, preferenceLines, type PlanRequestWithPrefs } from "./plan-rules";
import { buildPlanUserMessage } from "./prompt";

const OWNER: PlanRequestWithPrefs = {
  daysPerWeek: 3,
  sessionMinutes: 60,
  focus: "hypertrophy",
  equipment: ["barbell", "dumbbell", "bench", "rack", "pull_up_bar", "kettlebell", "cable", "machine"],
  notes: "",
  experience: "intermediate",
  favorites: [],
  avoided: [],
  preferences: { split: "full_body", emphasis: "hypertrophy", repRange: "7-12", supersetStyle: "mostly" },
};

describe("AI plans follow the engine's rules", () => {
  it("puts the lifter's preferences in the prompt", () => {
    const msg = buildPlanUserMessage(OWNER, planCatalogue(OWNER.equipment, { favorites: [], avoided: [] }));
    expect(msg).toContain("Preference keys: split=full_body emphasis=hypertrophy repRange=7-12 supersets=mostly");
    expect(msg).toContain("7–12 on main and secondary compounds, 10–15 on accessories");
    expect(preferenceLines({ ...OWNER, preferences: null }).join("\n")).toContain("supersets=some");
  });

  it("asks for a role and progression mode on every exercise", () => {
    const s = JSON.stringify(planOutputSchema());
    expect(s).toContain('"role"');
    expect(s).toContain('"top_set"');
  });

  it("the fake model returns a plan built from pairs that passes the audit", async () => {
    const result = await generatePlan({ provider: createFakeProvider({ chunkDelayMs: 0 }), request: OWNER, context: null, id: "p", now: 1 });
    expect(result.issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(result.origin).toBe("ai");
    const p = result.program;
    expect(p.blockWeeks).toBe(6);
    expect(p.days).toHaveLength(3);
    for (const d of p.days) {
      const work = d.exercises.filter((e) => e.role !== "primer" && e.role !== "power");
      expect(work.filter((e) => e.supersetGroup).length).toBeGreaterThanOrEqual(work.length / 2);
      expect(d.exercises.every((e) => e.role && e.progression)).toBe(true);
    }
    const audit = auditProgram(p, { goal: "build_muscle", experience: "intermediate", emphasis: "hypertrophy" });
    expect(audit.errors).toEqual([]);
  });

  it("flags a day that ignores 'mostly supersets'", async () => {
    const result = await generatePlan({ provider: createFakeProvider({ chunkDelayMs: 0 }), request: OWNER, context: null, id: "p", now: 1 });
    const straight = { ...result.program, days: result.program.days.map((d) => ({ ...d, exercises: d.exercises.map((e) => ({ ...e, supersetGroup: null })) })) };
    expect(aiPlanIssues(straight, OWNER, planCatalogue(OWNER.equipment)).some((i) => i.severity === "error" && /superset pairs/.test(i.message))).toBe(true);
  });

  it("falls back to the rule engine with the same preferences", async () => {
    const provider = createFakeProvider({ chunkDelayMs: 0, json: () => ({ days: [] }) });
    const result = await generatePlan({ provider, request: OWNER, context: null, id: "fb", now: 1 });
    expect(result.origin).toBe("fallback");
    const paired = result.program.days.flatMap((d) => d.exercises).filter((e) => e.supersetGroup).length;
    expect(paired).toBeGreaterThan(0);
  });
});

describe("HYROX plans from the coach", () => {
  const RACE: PlanRequestWithPrefs = {
    ...OWNER,
    focus: "hyrox",
    equipment: [...EQUIPMENT_PRESETS.race_gym],
    preferences: { split: "auto", emphasis: "strength", repRange: "4-6", supersetStyle: "some", raceSessions: "mixed", metconRunM: 500 },
  };
  const fake = () => createFakeProvider({ chunkDelayMs: 0 });

  it("describes the race week instead of a split", () => {
    const lines = preferenceLines(RACE).join("\n");
    expect(lines).toContain("Strength A, Metcon, Strength B");
    expect(lines).toContain('supersetGroup "metcon" and role "metcon"');
    expect(lines).toContain("repMin = repMax = 500");
    expect(lines).toContain("race=mixed run=500");
    expect(lines).toContain("sled_push");
    expect(lines).not.toMatch(/^Split:/m);
    expect(preferenceLines(OWNER).join("\n")).not.toContain("race=");
    expect(preferenceLines({ ...RACE, preferences: { ...RACE.preferences!, metconRunM: 0 } }).join("\n")).toContain("No run: the block is");
  });

  it("keeps the runs' distance and the rounds of a plan the model returns", async () => {
    const result = await generatePlan({ provider: fake(), request: RACE, context: null, id: "r", now: 1 });
    expect(result.origin).toBe("ai");
    expect(result.issues.filter((i) => i.severity === "error")).toEqual([]);
    const metcon = result.program.days[1]!.exercises.filter(isMetcon);
    expect(metcon[0]).toMatchObject({ exerciseId: "run", repMin: 500, repMax: 500 });
    expect(new Set(metcon.map((e) => e.sets)).size).toBe(1);
  });

  it("rejects a race week with no race stations", async () => {
    const { program } = await generatePlan({ provider: fake(), request: RACE, context: null, id: "r", now: 1 });
    const lifting = { ...program, days: program.days.map((d) => ({ ...d, exercises: d.exercises.filter((e) => !isMetcon(e)) })) };
    expect(aiPlanIssues(lifting, RACE, planCatalogue(RACE.equipment)).some((i) => i.severity === "error" && /HYROX week needs metcons/.test(i.message))).toBe(true);
  });

  it("falls back to an engine plan with the same sessions and run", async () => {
    const result = await generatePlan({ provider: createFakeProvider({ chunkDelayMs: 0, json: () => ({ days: [] }) }), request: { ...RACE, preferences: { ...RACE.preferences!, raceSessions: "metcon", metconRunM: 1000 } }, context: null, id: "fb", now: 1 });
    expect(result.origin).toBe("fallback");
    expect(result.program.days.map((d) => d.label)).toEqual(["Metcon A", "Metcon B", "Metcon C"]);
    expect(result.program.days.every((d) => d.exercises.some((e) => e.exerciseId === "run" && e.repMin === 1000))).toBe(true);
  });
});
