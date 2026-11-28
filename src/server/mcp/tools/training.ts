import { z } from "zod";
import {
  bestE1rm,
  liftMeasure,
  liftTrend,
  recordKind,
  completedWorkingSets,
  exerciseHistory,
  getExercise,
  isLive,
  personalRecords,
  progressionInsights,
  inActivePlan,
  nextPrescriptionFor,
  regionRecovery,
  workoutVolumeKg,
  type PersonalRecord,
  type UserData,
  type Workout,
} from "@/domain";
import { defineTool, ToolFailure } from "./define";
import {
  cursorInput,
  dayInput,
  exerciseName,
  fmtMass,
  iso,
  limitInput,
  mass,
  page,
  requireExercise,
  setLabel,
  groupLabels,
  unitInput,
  dayRange,
} from "../format";
import type { MassUnit } from "@/domain";

function prsByWorkout(data: UserData, asOf: number): Map<string, PersonalRecord[]> {
  const map = new Map<string, PersonalRecord[]>();
  for (const pr of personalRecords(data.workouts, { asOf, benchmarks: data.benchmarkResults })) {
    map.set(pr.workoutId, [...(map.get(pr.workoutId) ?? []), pr]);
  }
  return map;
}

function durationMin(w: Workout): number | null {
  return w.endedAt ? Math.max(0, Math.round((w.endedAt - w.startedAt) / 60_000)) : null;
}

export function prJson(pr: PersonalRecord, data: UserData, unit: MassUnit) {
  return {
    exerciseId: pr.exerciseId,
    exercise: exerciseName(pr.exerciseId, data.customExercises),
    workoutId: pr.workoutId,
    at: iso(pr.achievedAt),
    /** "e1rm": a new best estimated 1RM (loaded compound lifts). "reps": more reps than before at this load or heavier. "load": a heaviest-yet load for the prescribed reps (power and accessory work). */
    kind: recordKind(pr),
    e1rm: recordKind(pr) === "e1rm" ? mass(pr.e1rmKg, unit) : null,
    previousE1rm: pr.previousE1rmKg == null ? null : mass(pr.previousE1rmKg, unit),
    ...(pr.kind === "reps" ? { previousReps: pr.previousReps ?? null } : {}),
    set: { weight: mass(pr.set.massKg, unit), reps: pr.set.reps },
  };
}

/** "Bench Press e1RM 102 kg", "Hammer Curl 14 kg × 12 (rep record)" or "Kettlebell Swing 24 kg × 10 (heaviest yet)". */
export function prText(pr: ReturnType<typeof prJson>, unit: MassUnit): string {
  if (pr.kind === "e1rm") return `${pr.exercise} e1RM ${pr.e1rm} ${unit}`;
  return `${pr.exercise} ${pr.set.weight} ${unit} × ${pr.set.reps} (${pr.kind === "load" ? "heaviest yet" : "rep record"})`;
}

export const listWorkouts = defineTool({
  name: "list_workouts",
  title: "List workouts",
  description:
    "Strength workouts in a date range, newest first, with duration, exercise and set counts, volume and PRs. " +
    "Defaults to the last 30 days. Paginate with `cursor`. Use get_workout for the sets of one session.",
  kind: "read",
  input: {
    from: dayInput.optional().describe("First day (YYYY-MM-DD), inclusive. Default: 30 days before `to`."),
    to: dayInput.optional().describe("Last day (YYYY-MM-DD), inclusive. Default: today."),
    include_active: z.boolean().optional().describe("Include a workout that is still in progress (default false)."),
    limit: limitInput(50, 20),
    cursor: cursorInput,
    unit: unitInput,
  },
  output: { workouts: z.array(z.looseObject({ id: z.string() })), total: z.number(), nextCursor: z.string().nullable(), unit: z.string() },
  async run(args, ctx) {
    const data = await ctx.data();
    const { mass: unit } = await ctx.units({ mass: args.unit });
    const range = dayRange(args.from, args.to, ctx.now, 30);
    const prs = prsByWorkout(data, ctx.now);
    const all = data.workouts
      .filter((w) => isLive(w) && w.startedAt >= range.from && w.startedAt <= range.to && (args.include_active || w.status === "completed"))
      .sort((a, b) => b.startedAt - a.startedAt);
    const p = page(all, args.cursor, args.limit ?? 20);
    const workouts = p.items.map((w) => {
      const done = w.exercises.filter((e) => completedWorkingSets(e).length > 0);
      return {
        id: w.id,
        name: w.name,
        status: w.status,
        kind: w.kind,
        startedAt: iso(w.startedAt),
        durationMin: durationMin(w),
        exercises: done.map((e) => exerciseName(e.exerciseId, data.customExercises)),
        workingSets: done.reduce((n, e) => n + completedWorkingSets(e).length, 0),
        volume: mass(workoutVolumeKg(w, data.customExercises), unit),
        prs: (prs.get(w.id) ?? []).map((pr) => prJson(pr, data, unit)),
      };
    });
    const text = workouts.length
      ? workouts
          .map(
            (w) =>
              `${w.startedAt!.slice(0, 10)} · ${w.name} (${w.id}) · ${w.durationMin ?? "?"} min · ${w.workingSets} sets · ${w.volume} ${unit} volume` +
              (w.prs.length ? ` · PRs: ${w.prs.map((pr) => prText(pr, unit)).join(", ")}` : ""),
          )
          .join("\n") + (p.nextCursor ? `\n… more (cursor ${p.nextCursor})` : "")
      : `No workouts between ${range.fromDay} and ${range.toDay}.`;
    return { structured: { workouts, total: p.total, nextCursor: p.nextCursor, unit }, text };
  },
});

export const getWorkout = defineTool({
  name: "get_workout",
  title: "Workout detail",
  description: "One workout with every exercise and set (weight, reps, duration, distance, RIR), notes, volume and the PRs it produced.",
  kind: "read",
  input: { workout_id: z.string().min(1).max(128).describe("Workout id from list_workouts."), unit: unitInput },
  output: { workout: z.looseObject({ id: z.string() }), unit: z.string() },
  async run(args, ctx) {
    const data = await ctx.data();
    const { mass: unit } = await ctx.units({ mass: args.unit });
    const w = data.workouts.find((x) => x.id === args.workout_id && isLive(x));
    if (!w) throw new ToolFailure(`No workout with id "${args.workout_id.slice(0, 80)}". Use list_workouts to find one.`);
    const prs = prsByWorkout(data, ctx.now).get(w.id) ?? [];
    const exercises = w.exercises.map((e) => ({
      exerciseId: e.exerciseId,
      name: exerciseName(e.exerciseId, data.customExercises),
      skipped: e.skipped ?? false,
      target: e.target,
      recommendedWeight: e.recommendedKg == null ? null : mass(e.recommendedKg, unit),
      rir: e.rir ?? null,
      notes: e.notes ?? null,
      sets: e.sets.map((s) => ({
        kind: s.kind,
        weight: mass(s.massKg, unit),
        reps: s.reps ?? null,
        durationS: s.durationS ?? null,
        distanceM: s.distanceM ?? null,
        rir: s.rir ?? null,
        completed: s.completedAt != null,
      })),
    }));
    const workout = {
      id: w.id,
      name: w.name,
      status: w.status,
      kind: w.kind,
      startedAt: iso(w.startedAt),
      endedAt: iso(w.endedAt),
      durationMin: durationMin(w),
      bodyweight: mass(w.bodyMassKg, unit),
      programId: w.programId ?? null,
      notes: w.notes ?? null,
      volume: mass(workoutVolumeKg(w, data.customExercises), unit),
      exercises,
      prs: prs.map((pr) => prJson(pr, data, unit)),
    };
    const lines = [
      `${w.name} · ${workout.startedAt!.slice(0, 16).replace("T", " ")} UTC · ${workout.durationMin ?? "?"} min · ${workout.volume} ${unit} volume`,
      ...w.exercises.map((e) => {
        const sets = groupLabels(completedWorkingSets(e).map((s) => setLabel(s, unit)));
        return `- ${exerciseName(e.exerciseId, data.customExercises)}${e.skipped ? " (skipped)" : ""}: ${sets.join("; ") || "no completed sets"}${e.rir != null ? ` · RIR ${e.rir}` : ""}`;
      }),
      prs.length ? `PRs: ${workout.prs.map((pr) => prText(pr, unit)).join(", ")}` : null,
      w.notes ? `Notes: ${w.notes}` : null,
    ].filter(Boolean);
    return { structured: { workout, unit }, text: lines.join("\n") };
  },
});

export const getExerciseHistory = defineTool({
  name: "get_exercise_history",
  title: "Exercise history",
  description:
    "History of one exercise: per-session best set, estimated 1RM (Epley; loaded compound lifts only), top weight, volume and reps (newest first), the all-time best, " +
    "and the recommended working weight for the next session.",
  kind: "read",
  input: {
    exercise_id: z.string().min(1).max(128).describe("Exercise id, e.g. bench_press (see search_exercises)."),
    limit: limitInput(100, 12).describe("Sessions to return (newest first, default 12)."),
    unit: unitInput,
  },
  output: {
    exercise: z.looseObject({ id: z.string() }),
    sessions: z.array(z.looseObject({})),
    best: z.looseObject({}).nullable(),
    nextRecommendation: z.looseObject({}).nullable(),
    unit: z.string(),
  },
  async run(args, ctx) {
    const data = await ctx.data();
    const { mass: unit } = await ctx.units({ mass: args.unit });
    const def = requireExercise(args.exercise_id, data.customExercises);
    const history = exerciseHistory(data.workouts, def.id, { asOf: ctx.now, custom: data.customExercises });
    // One measure per lift (as in the app): an e1RM only for loaded compound lifts.
    const measure = liftMeasure(def);
    const withE1rm = measure === "e1rm";
    const sessions = history
      .slice()
      .reverse()
      .slice(0, args.limit ?? 12)
      .map((s) => ({
        workoutId: s.workoutId,
        at: iso(s.at),
        bestSet: s.bestSet ? { weight: mass(s.bestSet.massKg, unit), reps: s.bestSet.reps } : null,
        e1rm: withE1rm && s.e1rmKg > 0 ? mass(s.e1rmKg, unit) : null,
        topWeight: mass(s.topMassKg, unit),
        volume: mass(s.volumeKg, unit),
        sets: s.sets,
        reps: s.reps,
        maxDurationS: s.maxDurationS || null,
        maxDistanceM: s.maxDistanceM || null,
        rir: s.rir,
      }));
    const best = withE1rm ? bestE1rm(data.workouts, def.id, { asOf: ctx.now, benchmarks: data.benchmarkResults }) : null;
    // Power and accessory work: the best set (power: the heaviest load done for the prescribed reps).
    const bestSet = withE1rm ? null : liftTrend(data.workouts, def.id, { asOf: ctx.now, custom: data.customExercises }).best;
    // The same next prescription as the app's exercise page and session summary.
    const nextWe = data.profile ? nextPrescriptionFor(data, def.id, ctx.now) : null;
    const firstSet = nextWe?.sets.find((s) => s.kind === "working");
    const next: { weight: number; sets: number; reps: number[]; rationale: string; source: string } | null =
      nextWe && firstSet
        ? {
            weight: mass(firstSet.massKg, unit),
            sets: nextWe.sets.filter((s) => s.kind === "working").length,
            reps: nextWe.sets.filter((s) => s.kind === "working").map((s) => s.targetReps ?? s.reps ?? s.durationS ?? s.distanceM ?? 0),
            rationale: nextWe.rationale ?? "",
            source: inActivePlan(data, def.id) ? "plan" : "added_by_hand",
          }
        : null;
    const text = [
      `${def.name}: ${history.length} session${history.length === 1 ? "" : "s"} logged.`,
      best ? `Best e1RM ${fmtMass(best.e1rmKg, unit)} on ${iso(best.at)!.slice(0, 10)}${best.set ? ` (${fmtMass(best.set.massKg, unit)} × ${best.set.reps})` : ""}.` : null,
      bestSet && bestSet.best.massKg > 0 ? `Best set ${fmtMass(bestSet.best.massKg, unit)} × ${bestSet.best.reps} on ${iso(bestSet.at)!.slice(0, 10)} (measured by ${measure === "load" ? "load for the prescribed reps" : "best set"}, no e1RM).` : null,
      ...sessions.map(
        (s) =>
          `${s.at!.slice(0, 10)}: ${s.bestSet ? `${s.bestSet.weight} ${unit} × ${s.bestSet.reps}` : `${s.reps.join("/")} reps`}` +
          (s.e1rm ? ` · e1RM ${s.e1rm} ${unit}` : "") +
          ` · ${s.sets} sets${s.rir != null ? ` · RIR ${s.rir}` : ""}`,
      ),
      next ? `Next time: ${next.sets} × ${next.reps.join(", ")}${next.weight > 0 ? ` at ${next.weight} ${unit}` : ""} — ${next.rationale}` : null,
    ].filter(Boolean);
    return {
      structured: {
        exercise: { id: def.id, name: def.name, tracking: def.tracking, measure },
        sessions,
        best: best
          ? { e1rm: mass(best.e1rmKg, unit), at: iso(best.at), source: best.source }
          : bestSet && bestSet.best.massKg > 0
            ? { set: { weight: mass(bestSet.best.massKg, unit), reps: bestSet.best.reps }, at: iso(bestSet.at) }
            : null,
        nextRecommendation: next,
        unit,
      },
      text: text.join("\n"),
    };
  },
});

export const getPersonalRecords = defineTool({
  name: "get_personal_records",
  title: "Personal records",
  description:
    "Personal records, newest first, each in its lift's measure: a new all-time best estimated 1RM for loaded compound lifts; for power and accessory work a set record (more reps at a load, or a heaviest-yet load for the prescribed reps). " +
    "Optionally for one exercise or since a date.",
  kind: "read",
  input: {
    exercise_id: z.string().min(1).max(128).optional().describe("Only PRs for this exercise."),
    since: dayInput.optional().describe("Only PRs on or after this day."),
    limit: limitInput(100, 20),
    unit: unitInput,
  },
  output: { records: z.array(z.looseObject({ exerciseId: z.string() })), total: z.number(), unit: z.string() },
  async run(args, ctx) {
    const data = await ctx.data();
    const { mass: unit } = await ctx.units({ mass: args.unit });
    if (args.exercise_id) requireExercise(args.exercise_id, data.customExercises);
    const since = args.since ? dayRange(args.since, undefined, ctx.now, 0).from : -Infinity;
    const all = personalRecords(data.workouts, { asOf: ctx.now, benchmarks: data.benchmarkResults })
      .filter((pr) => (!args.exercise_id || pr.exerciseId === args.exercise_id) && pr.achievedAt >= since)
      .reverse();
    const records = all.slice(0, args.limit ?? 20).map((pr) => prJson(pr, data, unit));
    const text = records.length
      ? records
          .map((r) => `${r.at!.slice(0, 10)} · ${r.kind === "e1rm" ? `${r.exercise}: e1RM ${r.e1rm} ${unit}${r.previousE1rm != null ? ` (was ${r.previousE1rm})` : ""} from ${r.set.weight} ${unit} × ${r.set.reps}` : prText(r, unit)}`)
          .join("\n")
      : "No personal records yet. PRs appear once an exercise beats its earlier best.";
    return { structured: { records, total: all.length, unit }, text };
  },
});

export const getRecovery = defineTool({
  name: "get_recovery",
  title: "Muscle recovery",
  description:
    "Recovery of six regions (chest, back, shoulders, arms, legs, core): fatigue 0–100, status fresh / recovering / fatigued, " +
    "last trained and when it is ready again. Based on recent training volume.",
  kind: "read",
  input: {},
  output: { regions: z.array(z.looseObject({ region: z.string() })) },
  async run(_args, ctx) {
    const data = await ctx.data();
    const regions = regionRecovery(data.workouts, ctx.now, { custom: data.customExercises }).map((r) => ({
      region: r.region,
      fatigue: Math.round(r.fatigue),
      status: r.status,
      lastTrainedAt: iso(r.lastTrainedAt),
      readyAt: iso(r.readyAt),
    }));
    const text = regions
      .map((r) => `${r.region}: ${r.status} (fatigue ${r.fatigue})${r.status !== "fresh" && r.readyAt ? `, ready ${r.readyAt.slice(0, 16).replace("T", " ")} UTC` : ""}`)
      .join("\n");
    return { structured: { regions }, text };
  },
});

export const getProgressionInsights = defineTool({
  name: "get_progression_insights",
  title: "Progression insights",
  description:
    "What the engine noticed in recent training, most important first: new PRs, lifts ready for more weight, lifts that need a deload, " +
    "plateaus and milestones, each with a suggested weight where relevant.",
  kind: "read",
  input: { limit: limitInput(50, 10), unit: unitInput },
  output: { insights: z.array(z.looseObject({ kind: z.string() })), unit: z.string() },
  async run(args, ctx) {
    const data = await ctx.data();
    const { mass: unit } = await ctx.units({ mass: args.unit });
    const insights = progressionInsights(data, ctx.now, { unit })
      .slice(0, args.limit ?? 10)
      .map((i) => ({
        kind: i.kind,
        exerciseId: i.exerciseId,
        exercise: getExercise(i.exerciseId, data.customExercises)?.name ?? i.exerciseId,
        title: i.title,
        detail: i.detail,
        currentWeight: i.currentKg == null ? null : mass(i.currentKg, unit),
        suggestedWeight: i.suggestedKg == null ? null : mass(i.suggestedKg, unit),
      }));
    const text = insights.length
      ? insights.map((i) => `[${i.kind}] ${i.exercise}: ${i.title} — ${i.detail}`).join("\n")
      : "No insights yet: they appear after a few sessions of the same exercises.";
    return { structured: { insights, unit }, text };
  },
});

export const TRAINING_TOOLS = [listWorkouts, getWorkout, getExerciseHistory, getPersonalRecords, getRecovery, getProgressionInsights];
