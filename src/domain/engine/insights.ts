/**
 * Progression insights, ported from ios/Credo/Credo/Services/OverloadEngine.swift with
 * kg-based steps (barbell lower body +5 kg, barbell upper body +2.5 kg, other loads one
 * exercise increment — the iOS app used +10 lb / +5 lb).
 *
 * Kinds, in priority order: pr, increase, deload, plateau, milestone. Per exercise a deload
 * suppresses plateau and increase; a plateau suppresses increase.
 *
 * The engine now acts on its own (PROGRAMMING.md §3.6), so the messages report what it did or
 * will do in the next session rather than suggesting it: an increase is already in the next
 * session's targets, a stall (three sessions flat at 0–1 reps in reserve) has already reset the
 * load, and a long plateau tells the lifter what happens next. PRs are judged on reps actually
 * performed, never on reported reps in reserve. Lifts not trained in the last four weeks get no
 * notes at all. A lift measured by its set (power and accessory work, `liftMeasure`) reports a
 * set record (more reps, or a heaviest-yet load), never a new estimated 1RM.
 */
import { getExercise } from "../catalog/exercises";
import type { Id, MassUnit, ProgressionInsight, Timestamp, UserData } from "../types";
import { MS_PER_DAY, displayMassValue, formatMass, roundLoadKg } from "../units";
import { bestE1rm, exerciseHistory, loggedExerciseIds, type ExerciseSession } from "./e1rm";
import { isAccessoryForRecords, personalRecords, recordKind } from "./prs";
import { describeStep, nextChangeFor, upcomingPrescriptions, type NextData, type NextStep, type Upcoming } from "./next-time";
import { workoutsAsOf } from "../records";

const PRIORITY: Record<ProgressionInsight["kind"], number> = { pr: 0, increase: 1, deload: 2, plateau: 3, milestone: 4 };
export const MILESTONES = [10, 25, 50, 100] as const;
const RECENT_DAYS = 7;
/** A lift not trained for this long gets no notes: a "load reset" on a lift dropped months ago is stale. */
export const INSIGHT_STALE_DAYS = 28;
const PLATEAU_WEEKS = 4;
const FLAT = 0.02;

function avg(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
}

/** Swift `detectDeload`: three sessions with no meaningful e1RM gain and average RIR ≤ 1. */
export function detectDeload(sessions: readonly ExerciseSession[]): boolean {
  if (sessions.length < 3) return false;
  const recent = sessions.slice(-3);
  const e = recent.map((s) => s.e1rmKg);
  const max = Math.max(...e);
  const min = Math.min(...e);
  const flat = max > 0 && (max - min) / max < FLAT;
  const before = sessions.slice(0, -3).map((s) => s.e1rmKg);
  const allTimeBefore = before.length > 0 ? Math.max(...before) : 0;
  const noImprovement = allTimeBefore > 0 && max <= allTimeBefore;
  const rirs = recent.map((s) => s.rir).filter((r): r is number => r != null);
  if (rirs.length === 0) return false;
  return (flat || noImprovement) && avg(rirs) <= 1;
}

/** Swift `detectPlateau`: compound lift, ≥ 4 weeks of history, ≥ 3 sessions in the last 4 weeks within 2%. */
export function detectPlateau(sessions: readonly ExerciseSession[], asOf: Timestamp, compound: boolean): boolean {
  if (!compound || sessions.length < 3) return false;
  const span = sessions[sessions.length - 1]!.at - sessions[0]!.at;
  if (span < PLATEAU_WEEKS * 7 * MS_PER_DAY) return false;
  const recent = sessions.filter((s) => s.at >= asOf - PLATEAU_WEEKS * 7 * MS_PER_DAY);
  if (recent.length < 3) return false;
  const e = recent.map((s) => s.e1rmKg);
  const max = Math.max(...e);
  return max > 0 && (max - Math.min(...e)) / max < FLAT;
}

/** An increase in the one next-time wording (`describeStep`): "+5 lb", "+1 rep a set", "+4 reps", "+5 s". */
export function increaseTitle(step: NextStep, unit: MassUnit, perSide?: boolean): string {
  return describeStep(step, unit, perSide);
}

type InsightData = Pick<UserData, "workouts" | "benchmarkResults" | "customExercises" | "profile"> & Partial<NextData>;

/**
 * Notes on recently trained lifts. Pass `upcoming` (`upcomingPrescriptions`) when the caller has
 * already built it, so the increase notes and the session summary share one build.
 */
export function progressionInsights(data: InsightData, asOf: Timestamp, opts: { unit?: MassUnit; upcoming?: Upcoming } = {}): ProgressionInsight[] {
  const unit = opts.unit ?? data.profile?.units.mass ?? "kg";
  const nextData: NextData = { programs: [], programState: null, preferences: null, gymProfiles: [], exerciseSettings: [], bodyMetrics: [], ...data };
  let upcoming = opts.upcoming;
  const fmt = (kg: number) => formatMass(kg, unit);
  const out: Array<ProgressionInsight & { at: Timestamp }> = [];
  const records = personalRecords(data.workouts, { asOf, benchmarks: data.benchmarkResults, custom: data.customExercises });
  // One pass for when each lift was last done, so stale lifts skip the per-lift work entirely.
  const lastDone = new Map<Id, Timestamp>();
  for (const w of workoutsAsOf(data.workouts, asOf)) for (const e of w.exercises) lastDone.set(e.exerciseId, w.startedAt);
  for (const exerciseId of loggedExerciseIds(data.workouts, asOf)) {
    if (asOf - (lastDone.get(exerciseId) ?? 0) > INSIGHT_STALE_DAYS * MS_PER_DAY) continue;
    const def = getExercise(exerciseId, data.customExercises);
    if (!def) continue;
    const all = exerciseHistory(data.workouts, exerciseId, { asOf, custom: data.customExercises });
    if (all.length === 0) continue;
    const last = all[all.length - 1]!;
    const recentEnough = asOf - last.at <= RECENT_DAYS * MS_PER_DAY;
    const loaded = all.filter((s) => s.e1rmKg > 0);
    const push = (i: Omit<ProgressionInsight, "exerciseId">) => out.push({ ...i, exerciseId, at: last.at });

    if (loaded.length > 0) {
      const latest = loaded[loaded.length - 1]!;
      // PR: the latest session beat every earlier session and any benchmark 1RM before it.
      const earlier = loaded.slice(0, -1).map((s) => s.performedE1rmKg);
      const bench = bestE1rm([], exerciseId, { asOf: latest.at - 1, benchmarks: data.benchmarkResults })?.e1rmKg ?? 0;
      const prevBest = Math.max(0, bench, ...earlier);
      const recent = asOf - latest.at <= RECENT_DAYS * MS_PER_DAY;
      if (isAccessoryForRecords({ exerciseId }, data.customExercises)) {
        const rec = records.findLast((r) => r.exerciseId === exerciseId && r.workoutId === latest.workoutId && r.kind === "reps");
        if (rec && recent) {
          const more = rec.previousReps != null ? rec.set.reps - rec.previousReps : 0;
          push(
            recordKind(rec) === "load"
              ? { kind: "pr", title: `Heaviest yet: ${fmt(rec.set.massKg)} × ${rec.set.reps}`, detail: "A heavier load than ever for the reps it asked for.", currentKg: rec.set.massKg }
              : {
                  kind: "pr",
                  title: `Rep record: ${fmt(rec.set.massKg)} × ${rec.set.reps}`,
                  detail: more > 0 ? `${more} more ${more === 1 ? "rep" : "reps"} than your best at this load or heavier.` : "More reps than ever at this load or heavier.",
                  currentKg: rec.set.massKg,
                },
          );
        }
      } else if (prevBest > 0 && latest.performedE1rmKg > prevBest + 0.05 && recent && latest.bestSet) {
        push({
          kind: "pr",
          // Whole units, as every other screen shows an est. 1RM.
          title: `New estimated 1RM: ${Math.round(displayMassValue(latest.performedE1rmKg, unit))} ${unit}`,
          detail: `Set during your last session with ${fmt(latest.bestSet.massKg)} × ${latest.bestSet.reps}.`,
          currentKg: latest.performedE1rmKg,
        });
      }

      if (detectDeload(loaded)) {
        const suggested = roundLoadKg(latest.topMassKg * 0.9, def, unit);
        push({
          kind: "deload",
          title: `Load reset to ${fmt(suggested)}`,
          detail: "Three sessions without progress at 0–1 reps in reserve, so Credo lowered the load for your next session and will build back up from there — usually past where you stalled.",
          currentKg: latest.topMassKg,
          suggestedKg: suggested,
        });
        continue;
      }

      const compound = def.compound && ["push", "pull", "hinge", "squat"].includes(def.pattern);
      if (detectPlateau(loaded, asOf, compound)) {
        push({
          kind: "plateau",
          title: "Flat for 4+ weeks",
          detail: "Credo keeps adding reps and load from your logs; if it stalls at 1–2 reps in reserve the engine changes the load and rep range, and rotates to a close variation next block if it stalls again.",
          currentKg: Math.max(...loaded.map((s) => s.e1rmKg)),
        });
        continue;
      }
    }

    // Increase: the engine's own next prescription (`nextChangeFor`, the same comparison as the
    // session summary) raises the load, the reps, the hold or the distance.
    if (recentEnough) {
      upcoming ??= upcomingPrescriptions(nextData, asOf);
      const change = nextChangeFor(nextData, exerciseId, asOf, { upcoming });
      if (change?.step) {
        const step = change.step;
        const why = change.next.rationaleShort ?? change.next.rationale;
        push({
          kind: "increase",
          title: increaseTitle(step, unit, def.perSide),
          detail: (why ? why.trim().replace(/[.]?$/, ". ") : "") + "It's already in your next session.",
          currentKg: step.metric === "load" ? step.from : last.topMassKg,
          suggestedKg: step.metric === "load" ? step.to : undefined,
        });
      }
    }

    if ((MILESTONES as readonly number[]).includes(all.length) && recentEnough) {
      push({
        kind: "milestone",
        title: `${all.length} sessions tracked`,
        detail: "Consistency is the foundation of progress — every session also sharpens your targets.",
      });
    }
  }
  return out
    .sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind] || b.at - a.at || a.exerciseId.localeCompare(b.exerciseId))
    .map((i) => {
      const { at, ...insight } = i;
      void at;
      return insight;
    });
}

/** Insights for one exercise (exercise detail page). */
export function insightsFor(data: Parameters<typeof progressionInsights>[0], exerciseId: Id, asOf: Timestamp): ProgressionInsight[] {
  return progressionInsights(data, asOf).filter((i) => i.exerciseId === exerciseId);
}
