import { describe, expect, it } from "vitest";
import { auditProgram } from "@/domain";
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
