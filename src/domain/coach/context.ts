/**
 * The coach's view of one user: a compact, structured, size-bounded snapshot of the numbers that
 * matter for coaching, built on the device (which holds the freshest data) and rendered into the
 * text block the model reads.
 *
 * Everything is in SI. `renderCoachContext` converts to the user's units at the edge.
 * Every list is capped (see `COACH_CONTEXT_LIMITS`), so the snapshot stays small whatever the
 * history: a few kilobytes for a heavy user.
 */
import { BENCHMARK_BY_ID } from "../catalog/benchmarks";
import { getExercise } from "../catalog/exercises";
import { currentVo2max, vo2maxPercentile } from "../cardio/vo2max";
import { maxHeartRate, weeklyZone2Minutes } from "../cardio/zones";
import { bestE1rm, loggedExerciseIds, setE1rm } from "../engine/e1rm";
import { progressionInsights } from "../engine/insights";
import { personalRecords } from "../engine/prs";
import { liftMeasure } from "../engine/measure";
import { regionRecovery } from "../engine/recovery";
import { blockStatus, type DeloadReason } from "../engine/block";
import { describePlanPreferences } from "../engine/describe";
import { formatRange } from "../engine/format";
import { emphasisForGoal } from "../engine/roles";
import { nextSession } from "../engine/session";
import { supersetStyleOf } from "../engine/supersets";
import { defaultRepRange } from "../engine/weights";
import { currentProteinTargetG, proteinByDay } from "../nutrition/targets";
import { isLive, completedWorkingSets } from "../records";
import { computeScores, weakestPillar } from "../scoring/credo";
import { sharePercents } from "../scoring/personal";
import { benchmarkPercentile } from "../scoring/norms";
import { strengthBreakdown } from "../scoring/strength";
import { currentBodyMassKg } from "../selectors/current";
import { avoidedIds, favoriteIds } from "../selectors/exercises";
import { workoutVolumeKg } from "../selectors/activity";
import { plannedVsLogged, weekVolume, type VolumeStatus } from "../selectors/volume";
import type {
  BenchmarkId,
  CardioProtocol,
  CardioType,
  DayKey,
  DistanceUnit,
  ExperienceLevel,
  InsightKind,
  MassUnit,
  MobilitySession,
  MuscleGroup,
  MuscleRegion,
  Pillar,
  ScoreCategory,
  Program,
  RepRangePreference,
  Sex,
  SplitPreference,
  SupersetStyle,
  Timestamp,
  TrainingEmphasis,
  TrainingGoal,
  UserData,
  Workout,
} from "../types";
import {
  MS_PER_DAY,
  addDays,
  ageFrom,
  dayKey,
  displayMassValue,
  formatDistance,
  formatDuration,
  formatMass,
  roundTo,
  startOfIsoWeek,
} from "../units";

export const COACH_CONTEXT_VERSION = 1;

/** Hard caps on every list in the snapshot. The server schema enforces the same numbers. */
export const COACH_CONTEXT_LIMITS = {
  name: 80,
  text: 240,
  components: 6,
  subscores: 8,
  keyLifts: 8,
  prs: 6,
  workouts: 16,
  exercisesPerWorkout: 10,
  programDayExercises: 12,
  cardio: 8,
  zone2Weeks: 4,
  proteinDays: 7,
  names: 24,
  insights: 5,
  benchmarks: 13,
  workoutDays: 28,
  /** One row per muscle group in the training-volume section. */
  muscles: 12,
} as const;

const L = COACH_CONTEXT_LIMITS;

export interface CoachSetSummary {
  massKg: number;
  reps: number | null;
  durationS: number | null;
  distanceM: number | null;
}

export interface CoachContext {
  v: typeof COACH_CONTEXT_VERSION;
  /** When the snapshot was built (device clock). */
  asOf: Timestamp;
  today: DayKey;
  units: { mass: MassUnit; distance: DistanceUnit };
  profile: {
    name: string;
    age: number;
    sex: Sex;
    heightCm: number | null;
    bodyMassKg: number;
    experience: ExperienceLevel;
    goal: TrainingGoal;
    /** e.g. "M, 40–44, 185 lb, Intermediate": the cohort the scores compare against. */
    demographic: string;
  } | null;
  scores: {
    credo: number | null;
    tier: string;
    weakest: Pillar | null;
    /** The categories that count toward this person's score, with each one's share of it. */
    pillars: Array<{
      pillar: ScoreCategory;
      /** Percent of the Credo Score. */
      share?: number;
      score: number | null;
      label: string;
      components: Array<{ label: string; score: number; weight: number; detail: string | null }>;
    }>;
  };
  strength: {
    subscores: Array<{ label: string; score: number | null; keyLift: string | null; e1rmKg: number | null }>;
    /** Best e1RM in the last 90 days of the heaviest logged loaded lifts. */
    keyLifts: Array<{ name: string; e1rmKg: number; at: Timestamp }>;
  };
  /** `kind: "reps"` = a set record (power and accessory work): more reps than before at that load or heavier (`previousReps`), or a heaviest-yet load for the prescribed reps (`previousReps` null). */
  prs: Array<{ exercise: string; e1rmKg: number; previousE1rmKg: number | null; massKg: number; reps: number; at: Timestamp; kind?: "reps"; previousReps?: number | null }>;
  program: {
    name: string;
    source: Program["source"];
    daysPerWeek: number;
    week: number;
    blockWeeks: number;
    isDeload: boolean;
    nextDay: { label: string; exercises: Array<{ name: string; sets: number; repMin: number; repMax: number }> } | null;
  } | null;
  workouts: Array<{
    date: DayKey;
    name: string;
    durationMin: number | null;
    volumeKg: number;
    exercises: Array<{ name: string; sets: number; best: CoachSetSummary | null }>;
  }>;
  cardio: {
    maxHr: number | null;
    zone2TargetMin: number;
    zone2ThisWeekMin: number;
    /** Zone 2+ minutes per ISO week, oldest first, current week last. */
    zone2Weekly: number[];
    recent: Array<{
      date: DayKey;
      type: CardioType;
      protocol: CardioProtocol;
      durationMin: number;
      distanceM: number | null;
      avgHr: number | null;
    }>;
  };
  vo2max: { value: number; source: "benchmark" | "resting_hr"; percentile: number | null; at: Timestamp } | null;
  stability: {
    /** Mobility, balance, stretch and warm-up sessions in the last 28 days. */
    sessions28: number;
    minutes28: number;
    kinds: Array<{ kind: MobilitySession["kind"]; count: number }>;
    /** Strength sessions in the last 28 days and how many had their warm-up done. */
    strengthSessions28: number;
    warmupsDone28: number;
  };
  protein: {
    targetG: number;
    todayG: number;
    daysLogged7: number;
    /** Mean of min(day / target, 1) over logged days in the last 7, 0–100. Null with no logs. */
    adherence7: number | null;
    days: Array<{ day: DayKey; grams: number }>;
  };
  exercises: { favorites: string[]; avoided: string[] };
  recovery: Array<{ region: MuscleRegion; status: "fresh" | "recovering" | "fatigued"; fatigue: number }>;
  insights: Array<{ kind: InsightKind; exercise: string; title: string; detail: string }>;
  benchmarks: Array<{ id: BenchmarkId; name: string; value: number; unit: string; percentile: number | null; at: Timestamp }>;
  /**
   * This week's training volume against the plan and the bands, the block position and the
   * lifter's programming preferences. Optional (additive): present when built with
   * `{ training: true }`.
   */
  training?: CoachTraining;
}

/** The effort standard every working set is prescribed at (PROGRAMMING.md §3.5). */
export const EFFORT_STANDARD = "1–2 reps in reserve on every working set (deload weeks 4+)";

export interface CoachTraining {
  /** ISO week, e.g. "2026-W48". */
  week: string;
  effort: string;
  preferences: {
    summary: string;
    split: SplitPreference;
    daysPerWeek: number;
    sessionMinutes: number;
    emphasis: TrainingEmphasis;
    repRange: RepRangePreference;
    supersetStyle: SupersetStyle;
  };
  block: {
    weekInBlock: number | "deload";
    blockNumber: number;
    blockWeeks: number;
    weeksUntilDeload: number;
    isDeload: boolean;
    reason: DeloadReason | null;
    skipped: null | "light_week" | "low_volume" | "layoff";
    detail: string;
  } | null;
  /** Hard sets this week: the plan's full week, logged so far, still to come, logged + to come. */
  totals: { planned: number; logged: number; remaining: number; projected: number };
  /** Hard sets per muscle this week against the weekly band. */
  muscles: Array<{ muscle: MuscleGroup; min: number; max: number; planned: number; logged: number; projected: number; status: VolumeStatus; projectedStatus: VolumeStatus }>;
}

const clip = (s: string, n: number = L.text) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const kg1 = (n: number) => roundTo(n, 1);

function exerciseName(id: string, data: Pick<UserData, "customExercises">): string {
  return clip(getExercise(id, data.customExercises)?.name ?? id, L.name);
}

/** The single best completed working set of one exercise in a workout. */
export function bestSetOf(
  sets: ReturnType<typeof completedWorkingSets>,
  tracking: "weight_reps" | "bodyweight_reps" | "duration" | "carry",
): CoachSetSummary | null {
  if (sets.length === 0) return null;
  const score = (s: (typeof sets)[number]) => {
    switch (tracking) {
      case "duration":
        return (s.durationS ?? 0) * 1000 + s.massKg;
      case "carry":
        return s.massKg * 1000 + (s.distanceM ?? 0) + (s.durationS ?? 0);
      case "bodyweight_reps":
        return s.massKg * 1000 + (s.reps ?? 0);
      default:
        return s.reps ? setE1rm({ massKg: s.massKg, reps: s.reps }) * 1000 + s.reps : s.massKg;
    }
  };
  const best = [...sets].sort((a, b) => score(b) - score(a))[0]!;
  return {
    massKg: kg1(best.massKg),
    reps: best.reps ?? null,
    durationS: best.durationS ?? null,
    distanceM: best.distanceM ?? null,
  };
}

function summarizeWorkout(w: Workout, data: Pick<UserData, "customExercises">) {
  const exercises = w.exercises
    .filter((e) => !e.skipped)
    .map((e) => {
      const def = getExercise(e.exerciseId, data.customExercises);
      const done = completedWorkingSets(e);
      return { name: exerciseName(e.exerciseId, data), sets: done.length, best: bestSetOf(done, def?.tracking ?? "weight_reps") };
    })
    .filter((e) => e.sets > 0)
    .slice(0, L.exercisesPerWorkout);
  return {
    date: dayKey(w.startedAt),
    name: clip(w.name, L.name),
    durationMin: w.endedAt ? Math.max(1, Math.round((w.endedAt - w.startedAt) / 60_000)) : null,
    volumeKg: Math.round(workoutVolumeKg(w, data.customExercises)),
    exercises,
  };
}

const statusOf = (sets: number, min: number, max: number, excluded: boolean): VolumeStatus => (excluded ? "excluded" : sets < min ? "below" : sets <= max ? "in" : "above");

/**
 * The training-volume section: this week's hard sets per muscle (planned for the full week,
 * logged so far, projected with the sessions still to come) against the bands, the block position
 * and deload status with its reason, the programming preferences and the effort standard. Bounded:
 * one row per muscle group, clipped text.
 */
export function buildCoachTraining(data: UserData, asOf: Timestamp): CoachTraining {
  const prefs = data.preferences;
  const goal = data.profile?.goal ?? "general_fitness";
  const emphasis = prefs?.emphasis ?? emphasisForGoal(goal);
  const pvl = plannedVsLogged(data, asOf);
  const wk = weekVolume(data, startOfIsoWeek(asOf), asOf);
  const status = blockStatus(data, asOf);
  const r1 = (n: number) => roundTo(n, 1);
  return {
    week: pvl.week,
    effort: EFFORT_STANDARD,
    preferences: {
      summary: clip(describePlanPreferences(prefs ?? {}, { goal, withMinutes: true })),
      split: prefs?.split ?? "auto",
      daysPerWeek: prefs?.daysPerWeek ?? 3,
      sessionMinutes: prefs?.sessionMinutes ?? 60,
      emphasis,
      repRange: prefs?.repRange ?? defaultRepRange(emphasis),
      supersetStyle: supersetStyleOf(prefs ?? {}),
    },
    block: status
      ? {
          weekInBlock: status.weekInBlock,
          blockNumber: status.blockNumber,
          blockWeeks: status.blockWeeks,
          weeksUntilDeload: status.weeksUntilDeload,
          isDeload: status.isDeload,
          reason: status.reason,
          skipped: status.skipped,
          detail: clip(status.detail),
        }
      : null,
    totals: { planned: r1(pvl.totals.planned), logged: r1(pvl.totals.logged), remaining: r1(pvl.totals.remaining), projected: r1(pvl.totals.projected) },
    muscles: wk.muscles.slice(0, L.muscles).map((row) => ({
      muscle: row.muscle,
      min: row.min,
      max: row.max,
      planned: r1(pvl.planned[row.muscle]),
      logged: r1(pvl.logged[row.muscle]),
      projected: r1(pvl.projected[row.muscle]),
      status: row.status,
      projectedStatus: statusOf(pvl.projected[row.muscle], row.min, row.max, row.status === "excluded"),
    })),
  };
}

/**
 * Build the coach snapshot from the full local data at `asOf`. Pure. `{ training: true }` adds the
 * training-volume section (`buildCoachTraining`).
 */
export function buildCoachContext(data: UserData, asOf: Timestamp, opts: { training?: boolean } = {}): CoachContext {
  const profile = data.profile;
  const units = profile?.units ?? { mass: "lb", distance: "mi" };
  const age = profile ? ageFrom(profile.birthYear, asOf) : null;
  const bodyMassKg = currentBodyMassKg(data, asOf);

  // Scores
  const scores = computeScores(data, asOf);
  const sharePct = sharePercents(scores.shares);
  const pillars = scores.enabled.map((p) => {
    const s = scores.categories[p];
    return {
      pillar: p,
      share: sharePct[p],
      score: s.score,
      label: clip(s.label, L.name),
      components: s.components.slice(0, L.components).map((c) => ({
        label: clip(c.label, L.name),
        score: Math.round(c.score),
        weight: c.weight,
        detail: c.detail ? clip(c.detail) : null,
      })),
    };
  });

  // Strength
  const breakdown = strengthBreakdown(data, asOf, { unit: units.mass });
  const since90 = asOf - 90 * MS_PER_DAY;
  const keyLifts = loggedExerciseIds(data.workouts, asOf)
    .map((id) => ({ id, def: getExercise(id, data.customExercises) }))
    .filter((x) => x.def && liftMeasure(x.def) === "e1rm")
    .map((x) => ({ id: x.id, best: bestE1rm(data.workouts, x.id, { since: since90, asOf, benchmarks: data.benchmarkResults }) }))
    .filter((x): x is { id: string; best: NonNullable<typeof x.best> } => !!x.best)
    .sort((a, b) => b.best.e1rmKg - a.best.e1rmKg)
    .slice(0, L.keyLifts)
    .map((x) => ({ name: exerciseName(x.id, data), e1rmKg: kg1(x.best.e1rmKg), at: x.best.at }));

  // PRs
  const prs = personalRecords(data.workouts, { asOf, benchmarks: data.benchmarkResults })
    .filter((p) => p.achievedAt >= since90)
    .sort((a, b) => b.achievedAt - a.achievedAt)
    .slice(0, L.prs)
    .map((p) => ({
      exercise: exerciseName(p.exerciseId, data),
      e1rmKg: kg1(p.e1rmKg),
      previousE1rmKg: p.previousE1rmKg === null ? null : kg1(p.previousE1rmKg),
      massKg: kg1(p.set.massKg),
      reps: p.set.reps,
      at: p.achievedAt,
      ...(p.kind === "reps" ? { kind: "reps" as const, previousReps: p.previousReps ?? null } : {}),
    }));

  // Program
  const next = nextSession(data, asOf);
  const program = next
    ? {
        name: clip(next.program.name, L.name),
        source: next.program.source,
        daysPerWeek: next.program.days.length,
        week: next.week,
        blockWeeks: next.program.blockWeeks,
        isDeload: next.isDeload,
        nextDay: {
          label: clip(next.day.label, L.name),
          exercises: next.day.exercises.slice(0, L.programDayExercises).map((e) => ({
            name: exerciseName(e.exerciseId, data),
            sets: e.sets,
            repMin: e.repMin,
            repMax: e.repMax,
          })),
        },
      }
    : null;

  // Workouts: last 28 days, newest first
  const from28 = asOf - L.workoutDays * MS_PER_DAY;
  const recentWorkouts = data.workouts
    .filter((w) => isLive(w) && w.status === "completed" && w.startedAt >= from28 && w.startedAt <= asOf)
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, L.workouts)
    .map((w) => summarizeWorkout(w, data));

  // Cardio
  const maxHr = age === null ? null : maxHeartRate(age, data.preferences?.maxHrOverride);
  const zone2TargetMin = data.preferences?.zone2TargetMinPerWeek ?? 150;
  const weekStart = startOfIsoWeek(asOf);
  const zone2Weekly =
    maxHr === null
      ? []
      : Array.from({ length: L.zone2Weeks }, (_, i) => {
          const back = L.zone2Weeks - 1 - i;
          const end = back === 0 ? asOf : addDays(weekStart, -7 * back + 7) - 1;
          return weeklyZone2Minutes(data.cardioSessions, { asOf: end, maxHr });
        });
  const recentCardio = data.cardioSessions
    .filter((s) => isLive(s) && s.startedAt >= from28 && s.startedAt <= asOf)
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, L.cardio)
    .map((s) => ({
      date: dayKey(s.startedAt),
      type: s.type,
      protocol: s.protocol,
      durationMin: Math.round(s.durationS / 60),
      distanceM: s.distanceM ?? null,
      avgHr: s.avgHr ?? null,
    }));

  // VO2 max
  const vo2 = currentVo2max(data, asOf);
  const vo2max = vo2
    ? {
        value: roundTo(vo2.value, 1),
        source: vo2.source,
        percentile: profile && age !== null ? Math.round(vo2maxPercentile(vo2.value, profile.sex, age)) : null,
        at: vo2.at,
      }
    : null;

  // Stability
  const mobility = data.mobilitySessions.filter((m) => isLive(m) && m.startedAt >= from28 && m.startedAt <= asOf);
  const kindCounts = new Map<MobilitySession["kind"], number>();
  for (const m of mobility) kindCounts.set(m.kind, (kindCounts.get(m.kind) ?? 0) + 1);
  const strength28 = data.workouts.filter(
    (w) => isLive(w) && w.status === "completed" && w.startedAt >= from28 && w.startedAt <= asOf,
  );

  // Protein
  const targetG = profile ? currentProteinTargetG(data, asOf) : 0;
  const byDay = proteinByDay(data.proteinEntries.filter((e) => e.loggedAt <= asOf));
  const today = dayKey(asOf);
  const days = Array.from({ length: L.proteinDays }, (_, i) => dayKey(addDays(asOf, -(L.proteinDays - 1 - i))));
  const logged = days.filter((d) => (byDay.get(d) ?? 0) > 0);
  const adherence7 =
    logged.length === 0 || targetG <= 0
      ? null
      : Math.round((logged.reduce((a, d) => a + Math.min(1, (byDay.get(d) ?? 0) / targetG), 0) / logged.length) * 100);

  // Exercises
  const favorites = favoriteIds(data).slice(0, L.names).map((id) => exerciseName(id, data));
  const avoided = avoidedIds(data).slice(0, L.names).map((id) => exerciseName(id, data));

  // Benchmarks: latest result per benchmark
  const latest = new Map<BenchmarkId, UserData["benchmarkResults"][number]>();
  for (const b of data.benchmarkResults) {
    if (!isLive(b) || b.testedAt > asOf) continue;
    const prev = latest.get(b.benchmarkId);
    if (!prev || b.testedAt > prev.testedAt) latest.set(b.benchmarkId, b);
  }
  const benchmarks = [...latest.values()]
    .sort((a, b) => b.testedAt - a.testedAt)
    .slice(0, L.benchmarks)
    .map((b) => {
      const def = BENCHMARK_BY_ID.get(b.benchmarkId);
      const pct =
        profile && age !== null
          ? benchmarkPercentile(b.benchmarkId, b.value, { sex: profile.sex, age, bodyMassKg: b.bodyMassKg || bodyMassKg })
          : null;
      return {
        id: b.benchmarkId,
        name: clip(def?.name ?? b.benchmarkId, L.name),
        value: roundTo(b.value, 1),
        unit: def?.unit ?? "",
        percentile: pct === null ? null : Math.round(pct),
        at: b.testedAt,
      };
    });

  return {
    v: COACH_CONTEXT_VERSION,
    asOf,
    today,
    units: { mass: units.mass, distance: units.distance },
    profile:
      profile && age !== null
        ? {
            name: clip(profile.name.trim() || "Athlete", L.name),
            age,
            sex: profile.sex,
            heightCm: profile.heightCm ?? null,
            bodyMassKg: kg1(bodyMassKg),
            experience: profile.experience,
            goal: profile.goal,
            demographic: clip(breakdown.demographic, L.name),
          }
        : null,
    scores: {
      credo: scores.credo,
      tier: clip(scores.label, L.name),
      weakest: weakestPillar(scores),
      pillars,
    },
    strength: {
      subscores: breakdown.subscores.slice(0, L.subscores).map((s) => ({
        label: clip(s.label, L.name),
        score: s.score,
        keyLift: s.keyLift ? clip(s.keyLift.name, L.name) : null,
        e1rmKg: s.e1rmKg === null ? null : kg1(s.e1rmKg),
      })),
      keyLifts,
    },
    prs,
    program,
    workouts: recentWorkouts,
    cardio: { maxHr, zone2TargetMin, zone2ThisWeekMin: zone2Weekly.at(-1) ?? 0, zone2Weekly, recent: recentCardio },
    vo2max,
    stability: {
      sessions28: mobility.length,
      minutes28: Math.round(mobility.reduce((a, m) => a + m.durationS, 0) / 60),
      kinds: [...kindCounts.entries()].map(([kind, count]) => ({ kind, count })),
      strengthSessions28: strength28.length,
      warmupsDone28: strength28.filter((w) => w.warmupDone).length,
    },
    protein: {
      targetG: Math.round(targetG),
      todayG: Math.round(byDay.get(today) ?? 0),
      daysLogged7: logged.length,
      adherence7,
      days: days.map((d) => ({ day: d, grams: Math.round(byDay.get(d) ?? 0) })),
    },
    exercises: { favorites, avoided },
    recovery: regionRecovery(data.workouts, asOf, { custom: data.customExercises }).map((r) => ({
      region: r.region,
      status: r.status,
      fatigue: Math.round(r.fatigue),
    })),
    insights: progressionInsights(data, asOf, { unit: units.mass })
      .slice(0, L.insights)
      .map((i) => ({ kind: i.kind, exercise: exerciseName(i.exerciseId, data), title: clip(i.title), detail: clip(i.detail) })),
    benchmarks,
    ...(opts.training ? { training: buildCoachTraining(data, asOf) } : {}),
  };
}

// ───────────────────────────── rendering ─────────────────────────────

const GOAL_LABEL: Record<TrainingGoal, string> = {
  longevity: "longevity",
  build_muscle: "build muscle",
  increase_strength: "increase strength",
  get_lean: "get lean",
  general_fitness: "general fitness",
  hyrox: "a HYROX race",
};

/** Short distances (carries) read better in metres whatever the distance unit. */
export function formatShortDistance(m: number, distance: DistanceUnit): string {
  return m < 1_000 ? `${Math.round(m)} m` : formatDistance(m, distance);
}

/** 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st… */
export function ordinal(n: number): string {
  const r = Math.round(n);
  const mod100 = r % 100;
  const suffix = mod100 >= 11 && mod100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[r % 10] ?? "th";
  return `${r}${suffix}`;
}

function fmtSet(s: CoachSetSummary, mass: MassUnit, distance: DistanceUnit): string {
  const load = s.massKg > 0 ? formatMass(s.massKg, mass) : "bodyweight";
  if (s.reps) return `${load} × ${s.reps}`;
  if (s.distanceM) return `${load} × ${formatShortDistance(s.distanceM, distance)}`;
  if (s.durationS) return `${s.massKg > 0 ? `${load} for ` : ""}${formatDuration(s.durationS)}`;
  return load;
}

function fmtBenchmark(value: number, unit: string, mass: MassUnit): string {
  switch (unit) {
    case "kg":
      return formatMass(value, mass);
    case "seconds":
      return formatDuration(value);
    case "reps":
      return `${value} reps`;
    case "watts":
      return `${Math.round(value)} W`;
    case "ml_kg_min":
      return `${value} ml/kg/min`;
    default:
      return String(value);
  }
}

const score = (s: number | null) => (s === null ? "— (not enough data)" : `${s}/100`);

/** The training-volume section of the context block. */
function renderTraining(t: CoachTraining, lines: string[]): void {
  lines.push("", `## Training volume this week (${t.week})`);
  lines.push(`Preferences: ${t.preferences.summary}. Effort standard: ${t.effort}.`);
  if (t.block) {
    const pos = t.block.isDeload ? `deload week (${t.block.reason ?? "scheduled"})` : `week ${t.block.weekInBlock} of ${t.block.blockWeeks}, block ${t.block.blockNumber}, next deload in ${t.block.weeksUntilDeload} week${t.block.weeksUntilDeload === 1 ? "" : "s"}`;
    lines.push(`Block: ${pos}${t.block.skipped ? ` (deload skipped: ${t.block.skipped.replace("_", " ")})` : ""}. ${t.block.detail}`.trim());
  }
  lines.push(`Hard sets: ${t.totals.logged} logged of ${t.totals.planned} planned; ${t.totals.remaining} still to come (projected ${t.totals.projected}).`);
  lines.push(
    `Per muscle (logged / planned, band): ${t.muscles
      .filter((m) => m.status !== "excluded")
      .map((m) => `${m.muscle} ${m.logged}/${m.planned} (${formatRange(m.min, m.max)}${m.projectedStatus === "in" ? "" : `, on course to be ${m.projectedStatus}`})`)
      .join("; ")}.`,
  );
}

/** The context block the model reads, in the user's units. Deterministic for a given snapshot. */
export function renderCoachContext(ctx: CoachContext): string {
  const { mass, distance } = ctx.units;
  const m = (kg: number) => formatMass(kg, mass);
  const lines: string[] = [];
  const section = (title: string) => lines.push("", `## ${title}`);

  lines.push(`# The athlete's Credo data (as of ${ctx.today})`);
  lines.push(`Units: ${mass}, ${distance}. Quote numbers in these units.`);

  section("Profile");
  if (ctx.profile) {
    const p = ctx.profile;
    lines.push(
      `${p.name}, ${p.age}, ${p.sex}, ${m(p.bodyMassKg)}${p.heightCm ? `, ${Math.round(p.heightCm)} cm` : ""}. ` +
        `Experience: ${p.experience}. Goal: ${GOAL_LABEL[p.goal]}. Scored against: ${p.demographic || "—"}.`,
    );
  } else {
    lines.push("No profile yet (not onboarded).");
  }

  section("Scores");
  lines.push(`Credo Score: ${score(ctx.scores.credo)}${ctx.scores.credo === null ? "" : ` (${ctx.scores.tier})`}.`);
  for (const p of ctx.scores.pillars) {
    const parts = p.components.map((c) => `${c.label} ${c.score}${c.detail ? ` (${c.detail})` : ""}`).join("; ");
    lines.push(`- ${p.pillar}: ${score(p.score)}${parts ? ` — ${parts}` : ""}`);
  }
  if (ctx.scores.weakest) lines.push(`Weakest pillar: ${ctx.scores.weakest}.`);

  section("Strength");
  const subs = ctx.strength.subscores
    .map((s) => `${s.label} ${s.score ?? "—"}${s.keyLift ? ` (${s.keyLift}${s.e1rmKg ? `, e1RM ${m(s.e1rmKg)}` : ""})` : ""}`)
    .join("; ");
  lines.push(`Subscores: ${subs || "none yet"}.`);
  if (ctx.strength.keyLifts.length) {
    lines.push(`Best e1RMs (90 days): ${ctx.strength.keyLifts.map((k) => `${k.name} ${m(k.e1rmKg)}`).join(", ")}.`);
  }
  if (ctx.prs.length) {
    lines.push("Recent PRs:");
    for (const p of ctx.prs) {
      lines.push(
        p.kind === "reps"
          ? `- ${dayKey(p.at)} ${p.exercise}: ${m(p.massKg)} × ${p.reps}, ` + (p.previousReps ? `rep record (was ${p.previousReps} reps)` : "heaviest yet for the prescribed reps")
          : `- ${dayKey(p.at)} ${p.exercise}: ${m(p.massKg)} × ${p.reps}, e1RM ${m(p.e1rmKg)}` +
              (p.previousE1rmKg ? ` (was ${m(p.previousE1rmKg)})` : ""),
      );
    }
  }

  section("Program");
  if (ctx.program) {
    const p = ctx.program;
    lines.push(
      `${p.name} (${p.source}), ${p.daysPerWeek} days/week, week ${p.week}` +
        `${p.blockWeeks ? `, deload after every ${p.blockWeeks} weeks` : ""}${p.isDeload ? ". THIS IS A DELOAD WEEK" : ""}.`,
    );
    if (p.nextDay) {
      lines.push(
        `Next session: ${p.nextDay.label} — ${p.nextDay.exercises
          .map((e) => `${e.name} ${e.sets}×${formatRange(e.repMin, e.repMax)}`)
          .join(", ")}.`,
      );
    }
  } else {
    lines.push("No active program.");
  }

  if (ctx.training) renderTraining(ctx.training, lines);

  section(`Strength sessions, last ${L.workoutDays} days (newest first)`);
  if (ctx.workouts.length === 0) lines.push("None logged.");
  for (const w of ctx.workouts) {
    const ex = w.exercises
      .map((e) => `${e.name} ${e.sets} ${e.sets === 1 ? "set" : "sets"}${e.best ? `, best ${fmtSet(e.best, mass, distance)}` : ""}`)
      .join("; ");
    lines.push(`- ${w.date} ${w.name}${w.durationMin ? ` (${w.durationMin} min)` : ""}, volume ${Math.round(displayMassValue(w.volumeKg, mass)).toLocaleString("en-US")} ${mass}: ${ex}`);
  }

  section("Cardio");
  lines.push(
    `Zone 2+ this week: ${ctx.cardio.zone2ThisWeekMin} of ${ctx.cardio.zone2TargetMin} min target.` +
      (ctx.cardio.zone2Weekly.length > 1 ? ` Last ${ctx.cardio.zone2Weekly.length} weeks: ${ctx.cardio.zone2Weekly.join(", ")} min.` : "") +
      (ctx.cardio.maxHr ? ` Max HR used: ${ctx.cardio.maxHr} bpm.` : ""),
  );
  for (const c of ctx.cardio.recent) {
    lines.push(
      `- ${c.date} ${c.type} (${c.protocol}) ${c.durationMin} min` +
        `${c.distanceM ? `, ${formatDistance(c.distanceM, distance)}` : ""}${c.avgHr ? `, avg HR ${c.avgHr}` : ""}`,
    );
  }
  lines.push(
    ctx.vo2max
      ? `VO₂ max: ${ctx.vo2max.value} ml/kg/min (${ctx.vo2max.source === "benchmark" ? "measured" : "estimated from resting HR"}, ${dayKey(ctx.vo2max.at)})` +
          `${ctx.vo2max.percentile !== null ? `, ${ordinal(ctx.vo2max.percentile)} percentile for age and sex` : ""}.`
      : "VO₂ max: unknown.",
  );

  section("Stability (last 28 days)");
  lines.push(
    `${ctx.stability.sessions28} mobility/balance/warm-up sessions, ${ctx.stability.minutes28} min` +
      `${ctx.stability.kinds.length ? ` (${ctx.stability.kinds.map((k) => `${k.kind} ×${k.count}`).join(", ")})` : ""}. ` +
      `Warm-up done before ${ctx.stability.warmupsDone28} of ${ctx.stability.strengthSessions28} strength sessions.`,
  );

  section("Protein (the only nutrition number Credo tracks)");
  if (ctx.protein.targetG > 0) {
    lines.push(
      `Target ${ctx.protein.targetG} g/day. Today ${ctx.protein.todayG} g. Logged ${ctx.protein.daysLogged7} of the last 7 days` +
        `${ctx.protein.adherence7 !== null ? `, averaging ${ctx.protein.adherence7}% of target on logged days` : ""}.`,
    );
    lines.push(`Last 7 days (g): ${ctx.protein.days.map((d) => `${d.day.slice(5)} ${d.grams}`).join(", ")}.`);
  } else {
    lines.push("No protein target yet.");
  }

  section("Exercise preferences");
  lines.push(`Favourites: ${ctx.exercises.favorites.join(", ") || "none"}.`);
  lines.push(`Avoided (never recommend): ${ctx.exercises.avoided.join(", ") || "none"}.`);

  section("Recovery");
  lines.push(ctx.recovery.map((r) => `${r.region} ${r.status}${r.status === "fresh" ? "" : ` (${r.fatigue}% fatigue)`}`).join(", ") || "Unknown.");

  if (ctx.insights.length) {
    section("Progression insights");
    for (const i of ctx.insights) lines.push(`- [${i.kind}] ${i.exercise}: ${i.title}. ${i.detail}`);
  }

  section("Latest benchmarks");
  if (ctx.benchmarks.length === 0) lines.push("None tested.");
  for (const b of ctx.benchmarks) {
    lines.push(
      `- ${b.name}: ${fmtBenchmark(b.value, b.unit, mass)}${b.percentile !== null ? ` (${ordinal(b.percentile)} percentile)` : ""}, ${dayKey(b.at)}`,
    );
  }

  return lines.join("\n");
}
