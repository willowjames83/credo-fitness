import { z } from "zod";
import {
  ageFrom,
  bestE1rm,
  liftMeasure,
  cmToFtIn,
  computeScores,
  currentBodyMassKg,
  currentProteinTargetG,
  getExercise,
  isLive,
  loggedExerciseIds,
  maxHeartRate,
  proteinTargetSource,
  scoreHistory,
  strengthBreakdown,
  weakestPillar,
  weekOverWeekDelta,
  type ScoreCategory,
} from "@/domain";
import { DEFAULT_ZONE2_TARGET_MIN } from "@/domain/scoring/cardio";
import { defineTool } from "./define";
import { iso, mass, massOrNull, ordinal, unitInput } from "../format";

const PILLAR_LABEL: Record<ScoreCategory, string> = {
  strength: "Strength",
  cardio: "Cardio",
  stability: "Stability",
  nutrition: "Nutrition",
  sleep: "Sleep",
  mind: "Mind",
  steps: "Steps",
  alcohol: "Alcohol",
};

const signed = (n: number | null) => (n == null ? "" : n > 0 ? ` (+${n} vs last week)` : n < 0 ? ` (${n} vs last week)` : " (no change vs last week)");

export const getProfile = defineTool({
  name: "get_profile",
  title: "Profile and settings",
  description:
    "The user's profile (name, age, sex, height, current bodyweight, experience, goal, units), training preferences " +
    "(days per week, session length, focus and excluded muscles), targets (daily protein, weekly Zone 2 minutes, max heart rate) " +
    "and gyms with their equipment. Call this first to learn the user's units and goal.",
  kind: "read",
  input: { unit: unitInput },
  output: {
    profile: z.looseObject({}).nullable(),
    preferences: z.looseObject({}).nullable(),
    targets: z.looseObject({}),
    gyms: z.array(z.looseObject({})),
    units: z.looseObject({}),
  },
  async run(args, ctx) {
    const data = await ctx.data();
    const units = await ctx.units({ mass: args.unit });
    const p = data.profile;
    const prefs = data.preferences;
    const age = p ? ageFrom(p.birthYear, ctx.now) : null;
    const bodyMassKg = p ? currentBodyMassKg(data, ctx.now) : null;
    const gyms = data.gymProfiles.filter(isLive).map((g) => ({
      id: g.id,
      name: g.name,
      location: g.location,
      equipment: g.equipment,
      active: g.id === prefs?.activeGymProfileId,
    }));
    const proteinG = currentProteinTargetG(data, ctx.now);
    const targets = {
      proteinGramsPerDay: proteinG || null,
      proteinTargetSource: proteinTargetSource(prefs),
      zone2MinutesPerWeek: prefs?.zone2TargetMinPerWeek ?? DEFAULT_ZONE2_TARGET_MIN,
      maxHeartRate: age != null ? maxHeartRate(age, prefs?.maxHrOverride) : null,
      maxHeartRateSource: prefs?.maxHrOverride ? "measured" : "age-predicted",
    };
    const profile = p
      ? {
          name: p.name,
          age,
          birthYear: p.birthYear,
          sex: p.sex,
          heightCm: p.heightCm ?? null,
          height: p.heightCm ? (units.mass === "lb" ? `${cmToFtIn(p.heightCm).ft}′${cmToFtIn(p.heightCm).in}″` : `${Math.round(p.heightCm)} cm`) : null,
          bodyweight: massOrNull(bodyMassKg, units.mass),
          experience: p.experience,
          goal: p.goal,
          onboardedAt: iso(p.onboardedAt),
        }
      : null;
    const preferences = prefs
      ? {
          daysPerWeek: prefs.daysPerWeek,
          sessionMinutes: prefs.sessionMinutes,
          supersets: prefs.enableSupersets,
          variety: prefs.variety,
          focusMuscles: prefs.focusMuscles,
          excludeMuscles: prefs.excludeMuscles,
          warmupBeforeWorkout: prefs.warmupBeforeWorkout,
        }
      : null;
    const text = p
      ? [
          `${p.name}, ${age}, ${p.sex}, ${p.experience}, goal ${p.goal.replace(/_/g, " ")}.`,
          `Bodyweight ${profile!.bodyweight} ${units.mass}. Units: ${units.mass}, ${units.distance}.`,
          prefs ? `Trains ${prefs.daysPerWeek}×/week, ${prefs.sessionMinutes} min sessions.` : null,
          `Targets: protein ${targets.proteinGramsPerDay ?? "—"} g/day, Zone 2 ${targets.zone2MinutesPerWeek} min/week, max HR ${targets.maxHeartRate ?? "—"}.`,
          gyms.length ? `Gyms: ${gyms.map((g) => `${g.name}${g.active ? " (active)" : ""}`).join(", ")}.` : null,
        ]
          .filter(Boolean)
          .join("\n")
      : "No profile yet: the user has not finished onboarding in Credo (or has not synced this device to their account).";
    return { structured: { profile, preferences, targets, gyms, units }, text };
  },
});

export const getScores = defineTool({
  name: "get_scores",
  title: "Credo Score and pillars",
  description:
    "The Credo Score (0–100) and the four pillar scores — strength 35%, cardio 35%, stability 15%, nutrition (protein) 15% — " +
    "with tier labels, the components that explain each score, the change since a week ago, and the weakest pillar. " +
    "A null score means not enough data yet (shown as —); pillars without data are left out of the composite.",
  kind: "read",
  input: {},
  output: {
    credo: z.looseObject({ score: z.number().nullable(), label: z.string() }),
    pillars: z.array(z.looseObject({ pillar: z.string(), score: z.number().nullable() })),
    weakestPillar: z.string().nullable(),
    asOf: z.string(),
  },
  async run(_args, ctx) {
    const data = await ctx.data();
    const scores = computeScores(data, ctx.now);
    const delta = weekOverWeekDelta(data, ctx.now);
    // The categories that count for this person (the four pillars by default), with their shares.
    const pillars = scores.enabled.map((pillar) => {
      const s = scores.categories[pillar];
      return {
        pillar,
        label: PILLAR_LABEL[pillar],
        score: s.score,
        tier: s.label,
        weight: Math.round(scores.shares[pillar] * 1000) / 1000,
        weekOverWeek: delta[pillar],
        components: s.components.map((c) => ({ key: c.key, label: c.label, score: c.score, weight: c.weight, detail: c.detail ?? null })),
      };
    });
    const weakest = weakestPillar(scores);
    const lines = [
      `Credo Score ${scores.credo ?? "—"} · ${scores.label}${signed(delta.credo)}`,
      ...pillars.map(
        (p) =>
          `${p.label} ${p.score ?? "—"} · ${p.tier}${signed(p.weekOverWeek)}` +
          (p.components.length ? `: ${p.components.map((c) => `${c.label} ${c.score}${c.detail ? ` (${c.detail})` : ""}`).join("; ")}` : ""),
      ),
      weakest ? `Weakest pillar: ${PILLAR_LABEL[weakest]}.` : null,
    ].filter(Boolean);
    return {
      structured: {
        credo: { score: scores.credo, label: scores.label, weekOverWeek: delta.credo },
        pillars,
        weakestPillar: weakest,
        asOf: iso(ctx.now)!,
      },
      text: lines.join("\n"),
    };
  },
});

export const getScoreHistory = defineTool({
  name: "get_score_history",
  title: "Score history",
  description:
    "Weekly Credo Score and pillar scores for the last N ISO weeks (oldest first), recomputed from the logged records at the end of each week. " +
    "The last point is the current week so far.",
  kind: "read",
  input: { weeks: z.number().int().min(1).max(52).optional().describe("Weeks of history (1–52, default 12).") },
  output: { weeks: z.array(z.looseObject({ weekStart: z.string() })) },
  async run(args, ctx) {
    const data = await ctx.data();
    const points = scoreHistory(data, { weeks: args.weeks ?? 12, asOf: ctx.now }).map((p) => ({
      weekStart: iso(p.weekStart)!.slice(0, 10),
      credo: p.credo,
      strength: p.strength,
      cardio: p.cardio,
      stability: p.stability,
      nutrition: p.nutrition,
    }));
    const text = points
      .map((p) => `${p.weekStart}: Credo ${p.credo ?? "—"} (S ${p.strength ?? "—"} · C ${p.cardio ?? "—"} · St ${p.stability ?? "—"} · N ${p.nutrition ?? "—"})`)
      .join("\n");
    return { structured: { weeks: points }, text: `Week starting → scores (S strength, C cardio, St stability, N nutrition)\n${text}` };
  },
});

export const getStrengthBreakdown = defineTool({
  name: "get_strength_breakdown",
  title: "Strength Score breakdown",
  description:
    "The Strength Score with its 8 subscores (upper push, upper pull, lower push, lower pull at 15% each; core, grip, carry, endurance at 10%), " +
    "the key lift behind each, its estimated 1RM, strength relative to bodyweight and percentile for the user's age and sex, " +
    "plus the best estimated 1RM of every logged loaded exercise in the last 90 days.",
  kind: "read",
  input: { unit: unitInput },
  output: {
    score: z.number().nullable(),
    tier: z.string(),
    demographic: z.string(),
    subscores: z.array(z.looseObject({ key: z.string() })),
    lifts: z.array(z.looseObject({ exerciseId: z.string() })),
    unit: z.string(),
  },
  async run(args, ctx) {
    const data = await ctx.data();
    const { mass: unit } = await ctx.units({ mass: args.unit });
    const b = strengthBreakdown(data, ctx.now, { unit });
    const subscores = b.subscores.map((s) => ({
      key: s.key,
      label: s.label,
      weight: s.weight,
      score: s.score,
      percentile: s.percentile == null ? null : Math.round(s.percentile),
      keyLift: s.keyLift,
      e1rm: massOrNull(s.e1rmKg, unit),
      relativeStrength: s.relativeStrength == null ? null : Math.round(s.relativeStrength * 100) / 100,
      value: s.unit === "kg" ? massOrNull(s.value, unit) : s.value,
      valueUnit: s.unit === "kg" ? unit : s.unit,
      at: iso(s.at),
    }));
    const since = ctx.now - 90 * 86_400_000;
    const lifts = loggedExerciseIds(data.workouts, ctx.now)
      // Loaded compound lifts only: an e1RM means nothing for a curl or a swing.
      .filter((id) => liftMeasure(getExercise(id, data.customExercises)) === "e1rm")
      .map((id) => ({ id, best: bestE1rm(data.workouts, id, { since, asOf: ctx.now, benchmarks: data.benchmarkResults }) }))
      .filter((l) => l.best && l.best.e1rmKg > 0)
      .sort((a, b2) => b2.best!.e1rmKg - a.best!.e1rmKg)
      .slice(0, 30)
      .map((l) => ({
        exerciseId: l.id,
        name: getExercise(l.id, data.customExercises)?.name ?? l.id,
        e1rm: mass(l.best!.e1rmKg, unit),
        from: l.best!.set ? { weight: mass(l.best!.set.massKg, unit), reps: l.best!.set.reps } : null,
        at: iso(l.best!.at),
      }));
    const text = [
      `Strength Score ${b.score.score ?? "—"} · ${b.score.label}${b.demographic ? ` (vs ${b.demographic})` : ""}`,
      ...subscores.map(
        (s) =>
          `${s.label} (${Math.round(s.weight * 100)}%): ${s.score ?? "—"}` +
          (s.keyLift ? ` — ${s.keyLift.name}${s.valueUnit !== unit && s.value != null ? `, ${s.value} ${s.valueUnit}` : s.e1rm != null ? `, e1RM ${s.e1rm} ${unit}` : ""}${s.percentile != null ? ` (${ordinal(s.percentile)} percentile)` : ""}` : " — no result in 90 days"),
      ),
      lifts.length ? `Best e1RMs (90 days): ${lifts.slice(0, 10).map((l) => `${l.name} ${l.e1rm} ${unit}`).join(", ")}` : null,
    ].filter(Boolean);
    return {
      structured: { score: b.score.score, tier: b.score.label, demographic: b.demographic, subscores, lifts, unit },
      text: text.join("\n"),
    };
  },
});

export const OVERVIEW_TOOLS = [getProfile, getScores, getScoreHistory, getStrengthBreakdown];
