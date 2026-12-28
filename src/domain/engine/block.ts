/**
 * Blocks, effort targets, deloads and layoffs (PROGRAMMING.md §3.5–3.6).
 *
 * Effort: working sets of strength work are prescribed at 1–2 reps in reserve every training
 * week (owner rule, replacing the original 3 → 2 → 2 → 1 ramp). Compound main and secondary
 * lifts target 2 (the last set of the final training week of a block may go to 1); accessories
 * and isolation target 1. Nothing is prescribed to failure: a reported 0 is an overshoot.
 * Easier by design: primer 4, power 3, carries and bracing core 2, a first exposure to an
 * exercise 3, the first week back from a layoff 3, deload weeks 4, and "run down" readiness +1.
 * From 60, heavily spine-loaded main lifts hold at 2 (never 1).
 *
 * Blocks (owner rules): six weeks of real training, then a deload week. Since effort does not
 * ramp, a block progresses through load and reps. Deload: about half the sets, ~90% loads,
 * 4+ reps in reserve, no top sets.
 *
 * The fatigue clock counts calendar (ISO) weeks of real training since the last deload, light
 * week, layoff or program start — a pure function of `(data, asOf)`, never stored:
 *  - a deload week (any session built as a deload) resets it;
 *  - a light week (logged hard sets ≤ 60% of the plan's weekly hard sets) is a de facto deload
 *    and resets it, so the next deload falls six training weeks later;
 *  - a week with no strength session is layoff territory and resets it (layoff rules apply);
 *  - when six training weeks are on the clock the next week is the deload — unless the three
 *    weeks before it together logged under 70% of three planned weeks (a low-volume stretch):
 *    then the deload is cut and the count restarts;
 *  - a reactive deload (two or more main lifts regressing in a week, or "low" readiness three
 *    sessions running) brings it forward; the count restarts after it.
 */
import { completedWorkingSets, isCompletedSession, isLive } from "../records";
import type { ExerciseDefinition, ExerciseRole, ExperienceLevel, Id, Program, ProgramState, Timestamp, UserData, Workout } from "../types";
import { MS_PER_DAY, addDays, startOfIsoWeek } from "../units";
import { exerciseHistory } from "./e1rm";
import { isAxiallyLoaded } from "./roles";
import { weeklyVolume } from "./volume";
import { strengthSessionsBetween, weekVolume } from "../selectors/volume";

// ───────────────────────────── block position ─────────────────────────────

export interface BlockPosition {
  /** 1-based block number since the program started. */
  block: number;
  /** 1-based training week within the block; `blockWeeks + 1` during a deload. */
  weekInBlock: number;
  blockWeeks: number;
  /** This week is a deload (scheduled or reactive). */
  isDeloadWeek: boolean;
  /** Last training week before the deload. */
  isFinalTrainingWeek: boolean;
  /** Monday the current block started (null when unknown). */
  blockStart?: Timestamp | null;
  /** Monday the previous block started. */
  previousBlockStart?: Timestamp | null;
}

/** First engine's positional rule: weeks `blockWeeks + 1`, `2 × (blockWeeks + 1)`, … */
export function isScheduledDeloadWeek(week: number, blockWeeks: number): boolean {
  return blockWeeks > 0 && week > 0 && week % (blockWeeks + 1) === 0;
}

/** Position from the program week counter alone (used when there is no logged history). */
export function positionFromWeek(week: number, blockWeeks: number): BlockPosition {
  const w = Math.max(1, Math.floor(week));
  if (blockWeeks <= 0) return { block: 1, weekInBlock: w, blockWeeks: 0, isDeloadWeek: false, isFinalTrainingWeek: false };
  const len = blockWeeks + 1;
  const weekInBlock = ((w - 1) % len) + 1;
  return { block: Math.floor((w - 1) / len) + 1, weekInBlock, blockWeeks, isDeloadWeek: weekInBlock === len, isFinalTrainingWeek: weekInBlock === blockWeeks };
}

// ───────────────────────────── effort targets ─────────────────────────────

/** Standing targets (owner rule: train to one or two reps in reserve). */
export const RIR_TARGET = {
  compound: 2,
  accessory: 1,
  core: 2,
  carry: 2,
  power: 3,
  metcon: 3,
  primer: 4,
  firstExposure: 3,
  layoffReturn: 3,
  deload: 4,
} as const;

export interface EffortContext {
  role: ExerciseRole;
  def?: Pick<ExerciseDefinition, "pattern" | "equipment" | "compound" | "id"> & Partial<ExerciseDefinition>;
  experience?: ExperienceLevel;
  age?: number;
  position?: BlockPosition | null;
  deload?: boolean;
  /** No logged history for this exercise yet. */
  firstExposure?: boolean;
  /** First week back after a layoff of 10+ days. */
  layoffReturn?: boolean;
  /** Readiness "low" adds one rep in reserve. */
  lowReadiness?: boolean;
}

/** Target reps in reserve for each working set of an exercise. */
export function targetRirs(sets: number, ctx: EffortContext): number[] {
  const out: number[] = [];
  for (let i = 0; i < sets; i++) out.push(targetRirForSet(i, sets, ctx));
  return out;
}

export function targetRirForSet(index: number, sets: number, ctx: EffortContext): number {
  let rir: number;
  switch (ctx.role) {
    case "primer":
      rir = RIR_TARGET.primer;
      break;
    case "power":
      rir = RIR_TARGET.power;
      break;
    case "carry":
      rir = RIR_TARGET.carry;
      break;
    case "core":
      rir = RIR_TARGET.core;
      break;
    case "accessory":
      rir = RIR_TARGET.accessory;
      break;
    case "metcon":
      rir = RIR_TARGET.metcon;
      break;
    default: {
      rir = RIR_TARGET.compound;
      const last = index === sets - 1;
      const axialOlder = (ctx.age ?? 0) >= 60 && ctx.def && isAxiallyLoaded(ctx.def as ExerciseDefinition);
      if (last && ctx.position?.isFinalTrainingWeek && ctx.experience !== "beginner" && !axialOlder) rir = 1;
    }
  }
  if (ctx.deload) return Math.max(rir, RIR_TARGET.deload);
  if (ctx.firstExposure) rir = Math.max(rir, RIR_TARGET.firstExposure);
  if (ctx.layoffReturn) rir = Math.max(rir, RIR_TARGET.layoffReturn);
  if (ctx.lowReadiness) rir += 1;
  return rir;
}

/** "with 1–2 in reserve" style phrase for a target. */
export function rirPhrase(rir: number): string {
  if (rir <= 1) return "1 in reserve";
  if (rir === 2) return "1–2 in reserve";
  return `${rir} in reserve`;
}

// ───────────────────────────── deload prescription ─────────────────────────────

/** Deload: about half the sets (§3.5). */
export const DELOAD_SET_FACTOR = 0.5;
/** Deload loads: ~90% of a normal session. */
export const DELOAD_LOAD_FACTOR = 0.9;

export function deloadSets(sets: number): number {
  return Math.max(1, Math.round(sets * DELOAD_SET_FACTOR));
}

// ───────────────────────────── layoffs ─────────────────────────────

export type LayoffTier = "none" | "short" | "medium" | "long";

export interface LayoffState {
  tier: LayoffTier;
  /** Days of the gap (from the last strength session before it to the first one after, or to asOf). */
  gapDays: number;
  /** Start of the session after the gap; null when the lifter has not trained since. */
  returnedAt: Timestamp | null;
  /** Strength sessions completed since the gap. */
  sessionsSince: number;
  /** Load cut for exercises last trained before the gap: 0.1, 0.2, 0.3. */
  loadCut: number;
  /** True during the first week back (fewer sessions since the gap than days in the plan). */
  firstWeek: boolean;
  /** Restart the block (43+ days). */
  restartBlock: boolean;
  /** Repeat week 1's effort targets (21+ days). */
  repeatWeekOne: boolean;
  /** Start of the gap (last session before it). */
  lastBefore: Timestamp | null;
}

/** Gap thresholds in days, §3.6. */
export const LAYOFF_TIERS: ReadonlyArray<{ tier: LayoffTier; minDays: number; cut: number }> = [
  { tier: "long", minDays: 43, cut: 0.3 },
  { tier: "medium", minDays: 21, cut: 0.2 },
  { tier: "short", minDays: 10, cut: 0.1 },
];

function tierFor(days: number) {
  return LAYOFF_TIERS.find((t) => days >= t.minDays) ?? { tier: "none" as const, cut: 0, minDays: 0 };
}

function strengthSessions(workouts: readonly Workout[], asOf: Timestamp): Workout[] {
  return workouts
    .filter((w) => isLive(w) && w.kind === "strength" && w.startedAt <= asOf && isCompletedSession(w) && w.exercises.some((e) => completedWorkingSets(e).length > 0))
    .sort((a, b) => a.startedAt - b.startedAt);
}

/**
 * Layoff state as of `asOf`: the most recent gap of 10+ days between strength sessions (or since
 * the last one), while the lifter is still within `daysPerCycle` sessions of coming back.
 */
export function layoffState(workouts: readonly Workout[], asOf: Timestamp, daysPerCycle = 3): LayoffState {
  const none: LayoffState = { tier: "none", gapDays: 0, returnedAt: null, sessionsSince: 0, loadCut: 0, firstWeek: false, restartBlock: false, repeatWeekOne: false, lastBefore: null };
  const ws = strengthSessions(workouts, asOf);
  if (ws.length === 0) return none;
  const last = ws[ws.length - 1]!;
  const sinceLast = (asOf - last.startedAt) / MS_PER_DAY;
  const pending = tierFor(sinceLast);
  if (pending.tier !== "none") {
    return { tier: pending.tier, gapDays: Math.floor(sinceLast), returnedAt: null, sessionsSince: 0, loadCut: pending.cut, firstWeek: true, restartBlock: pending.tier === "long", repeatWeekOne: pending.tier !== "short", lastBefore: last.startedAt };
  }
  // Look back for a gap the lifter is still returning from.
  for (let k = ws.length - 1; k >= 1 && ws.length - k <= daysPerCycle; k--) {
    const gap = (ws[k]!.startedAt - ws[k - 1]!.startedAt) / MS_PER_DAY;
    const t = tierFor(gap);
    if (t.tier === "none") continue;
    const sessionsSince = ws.length - k;
    const firstWeek = sessionsSince < daysPerCycle;
    if (!firstWeek) return none;
    return { tier: t.tier, gapDays: Math.floor(gap), returnedAt: ws[k]!.startedAt, sessionsSince, loadCut: t.cut, firstWeek, restartBlock: t.tier === "long", repeatWeekOne: t.tier !== "short", lastBefore: ws[k - 1]!.startedAt };
  }
  return none;
}

// ───────────────────────────── deload status ─────────────────────────────

export type DeloadReason = "scheduled" | "regression" | "readiness";

/** A week at or below this fraction of planned hard sets is a light week (a de facto deload). */
export const LIGHT_WEEK_FRACTION = 0.6;
/** Three weeks together below this fraction of planned volume cut the scheduled deload. */
export const LOW_VOLUME_FRACTION = 0.7;
/** Weeks in the low-volume stretch. */
export const LOW_VOLUME_WEEKS = 3;
/** e1RM drop that counts as a regression (beyond day-to-day noise of ~2%). */
export const REGRESSION_DROP = 0.03;
/** Low readiness this many sessions running triggers a deload. */
export const LOW_READINESS_RUN = 3;

export type WeekKind = "training" | "light" | "deload" | "empty" | "cut";

export interface DeloadStatus {
  isDeload: boolean;
  reason: DeloadReason | null;
  /** Why a deload that would otherwise be due is not happening. */
  skipped: null | "light_week" | "low_volume" | "layoff";
  /** Training week in the block (1…blockWeeks) or "deload". */
  weekInBlock: number | "deload";
  /** 1-based block count since the program started. */
  blockNumber: number;
  /** Full training weeks before the next deload (0 during a deload). */
  weeksUntilDeload: number;
  /** Training weeks on the fatigue clock before this week. */
  trainingWeeks: number;
  blockWeeks: number;
  /** Planned hard sets per week (the comparison basis). */
  plannedWeeklySets: number;
  /** Plain-language explanation for the UI. */
  detail: string;
  /** Each completed week since the program started, oldest first. */
  history: Array<{ start: Timestamp; kind: WeekKind; hardSets: number; fraction: number }>;
  position: BlockPosition;
}

function programStart(data: Pick<UserData, "workouts" | "programState">, program: Program, asOf: Timestamp): Timestamp {
  const state = data.programState;
  const first = data.workouts.filter((w) => isLive(w) && w.programId === program.id && w.startedAt <= asOf).reduce((a, w) => Math.min(a, w.startedAt), Infinity);
  const started = state?.activeProgramId === program.id && state.startedAt != null ? state.startedAt : Infinity;
  const t = Math.min(first, started, program.createdAt > 0 ? Math.max(program.createdAt, 0) : Infinity);
  return Number.isFinite(t) && t <= asOf ? t : asOf;
}

function mainLiftIds(program: Program): Id[] {
  const ids = new Set<Id>();
  for (const d of program.days) for (const e of d.exercises) if (e.role === "main") ids.add(e.exerciseId);
  if (ids.size === 0) for (const d of program.days) if (d.exercises[0]) ids.add(d.exercises[0].exerciseId);
  return [...ids];
}

const dateText = (t: Timestamp) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const pct = (f: number) => `${Math.round(f * 100)}%`;
const weeksText = (n: number) => `${n} week${n === 1 ? "" : "s"}`;

/**
 * The deload state of the next session: derived from the logged history and the calendar. Pure.
 */
export function deloadStatus(
  data: Pick<UserData, "workouts" | "customExercises" | "profile" | "preferences" | "programState">,
  program: Program,
  asOf: Timestamp,
): DeloadStatus {
  const N = program.blockWeeks;
  const planned = weeklyVolume(program, data.customExercises).hardSets;
  const cycle = Math.max(1, program.days.length);
  const thisWeek = startOfIsoWeek(asOf);
  const start = startOfIsoWeek(programStart(data, program, asOf));
  const history: DeloadStatus["history"] = [];
  let clock = 0;
  let block = 1;
  let blockStart: Timestamp = start;
  let previousBlockStart: Timestamp | null = null;
  let lastReset: { kind: WeekKind; start: Timestamp; fraction: number } | null = null;
  const newBlock = (at: Timestamp) => {
    if (at !== blockStart) {
      previousBlockStart = blockStart;
      block++;
    }
    blockStart = at;
  };
  for (let w = start; w < thisWeek; w = addDays(w, 7)) {
    const wk = weekVolume(data, w);
    const fraction = planned > 0 ? wk.hardSets / planned : 1;
    let kind: WeekKind;
    if (N > 0 && clock >= N && !wk.deload) {
      // The deload was due this week; low volume before it cuts it.
      const prev = history.slice(-LOW_VOLUME_WEEKS);
      const sum = prev.reduce((a, h) => a + h.hardSets, 0);
      const lowStretch = prev.length === LOW_VOLUME_WEEKS && planned > 0 && sum < LOW_VOLUME_FRACTION * LOW_VOLUME_WEEKS * planned;
      kind = lowStretch ? "cut" : wk.sessions === 0 ? "empty" : "deload";
    } else if (wk.deload) kind = "deload";
    else if (wk.sessions === 0) kind = "empty";
    else if (planned > 0 && wk.hardSets <= LIGHT_WEEK_FRACTION * planned) kind = "light";
    else kind = "training";
    history.push({ start: w, kind, hardSets: wk.hardSets, fraction });
    if (kind === "training") clock++;
    else if (kind === "cut") {
      clock = 1;
      lastReset = { kind, start: w, fraction };
      newBlock(w);
    } else {
      clock = 0;
      lastReset = { kind, start: w, fraction };
      newBlock(addDays(w, 7));
    }
  }

  const layoff = layoffState(data.workouts, asOf, cycle);
  const ws = strengthSessionsBetween(data.workouts, start, asOf + 1).filter((w) => w.programId === program.id);
  const thisWeekSessions = ws.filter((w) => w.startedAt >= thisWeek);
  const position = (deload: boolean): BlockPosition => ({
    block,
    weekInBlock: deload ? N + 1 : Math.min(Math.max(1, clock + 1), Math.max(1, N || clock + 1)),
    blockWeeks: N,
    isDeloadWeek: deload,
    isFinalTrainingWeek: N > 0 && !deload && clock + 1 === N,
    blockStart,
    previousBlockStart,
  });
  const base = { blockNumber: block, trainingWeeks: clock, blockWeeks: N, plannedWeeklySets: planned, history };
  const make = (isDeload: boolean, reason: DeloadReason | null, skipped: DeloadStatus["skipped"], detail: string): DeloadStatus => ({
    ...base,
    isDeload,
    reason,
    skipped,
    weekInBlock: isDeload ? "deload" : position(false).weekInBlock,
    weeksUntilDeload: isDeload || N <= 0 ? 0 : Math.max(0, N - clock),
    detail,
    position: position(isDeload),
  });

  if (N <= 0) return make(false, null, null, "This program has no scheduled deloads.");
  if (layoff.tier !== "none") {
    return make(false, null, "layoff", "No deload this week: you are coming back from a break, so the week builds you back up instead.");
  }

  // A deload already under way this week (or a reactive run still within one cycle) continues.
  let trailing = 0;
  for (let i = ws.length - 1; i >= 0 && ws[i]!.isDeload; i--) trailing++;
  if (thisWeekSessions.some((w) => w.isDeload) || (trailing > 0 && trailing < cycle)) {
    return make(true, clock >= N ? "scheduled" : "regression", null, "Deload week: about half the sets at ~90% of normal loads, 4+ reps in reserve.");
  }

  if (clock >= N) {
    const prev = history.slice(-LOW_VOLUME_WEEKS);
    const sum = prev.reduce((a, h) => a + h.hardSets, 0);
    if (prev.length === LOW_VOLUME_WEEKS && planned > 0 && sum < LOW_VOLUME_FRACTION * LOW_VOLUME_WEEKS * planned) {
      const avg = sum / (LOW_VOLUME_WEEKS * planned);
      return { ...make(false, null, "low_volume", `Deload skipped: the last three weeks averaged ${pct(avg)} of planned volume, so there is little fatigue to shed. Next deload in ${weeksText(N)}.`), weekInBlock: 1, weeksUntilDeload: N, trainingWeeks: 0 };
    }
    return make(true, "scheduled", null, `Scheduled deload after ${weeksText(N)} of training: about half the sets at ~90% of normal loads, 4+ reps in reserve.`);
  }

  // Reactive triggers, on sessions since the last deload.
  let lastDeloadIdx = -1;
  ws.forEach((w, i) => {
    if (w.isDeload) lastDeloadIdx = i;
  });
  const fresh = ws.slice(lastDeloadIdx + 1);
  const lows = fresh.slice(-LOW_READINESS_RUN);
  if (lows.length === LOW_READINESS_RUN && lows.every((w) => w.readiness === "low")) {
    return make(true, "readiness", null, "You've felt run down three sessions running, so Credo brought the deload forward.");
  }
  const freshIds = new Set(fresh.map((w) => w.id));
  let regressions = 0;
  for (const id of mainLiftIds(program)) {
    const h = exerciseHistory(fresh, id, { asOf }).filter((x) => freshIds.has(x.workoutId) && x.performedE1rmKg > 0);
    if (h.length < 2) continue;
    const last = h[h.length - 1]!;
    const prev = h[h.length - 2]!;
    // A regression is a worse performance that also missed its targets — a lighter session the
    // engine prescribed on purpose (stall response, new block) is not one.
    const w = fresh.find((x) => x.id === last.workoutId);
    const missed = w?.exercises.some((e) => e.exerciseId === id && e.sets.some((st) => st.kind === "working" && st.completedAt && st.targetReps != null && (st.reps ?? 0) < st.targetReps)) ?? true;
    if (last.at >= asOf - 7 * MS_PER_DAY && missed && last.performedE1rmKg < prev.performedE1rmKg * (1 - REGRESSION_DROP)) regressions++;
  }
  if (regressions >= 2) {
    return make(true, "regression", null, `${regressions} main lifts went backwards this week — a sign of accumulated fatigue, so Credo brought the deload forward.`);
  }

  const left = N - clock;
  let detail = `Week ${clock + 1} of ${N}. Next deload in ${weeksText(left)}.`;
  if (lastReset && (lastReset as { kind: WeekKind }).kind === "light" && clock < N) {
    const r = lastReset as { start: Timestamp; fraction: number };
    detail = `Week of ${dateText(r.start)} was a light week (${pct(r.fraction)} of planned sets), so the six-week count restarted. Next deload in ${weeksText(left)}.`;
    return make(false, null, clock === 0 ? "light_week" : null, detail);
  }
  return make(false, null, null, detail);
}

/** UI-facing block position for the active program (see `deloadStatus` for the full picture). */
export function blockStatus(
  data: Pick<UserData, "workouts" | "customExercises" | "profile" | "preferences" | "programState" | "programs">,
  asOf: Timestamp,
): DeloadStatus | null {
  const program = data.programs.find((p) => p.id === data.programState?.activeProgramId && isLive(p));
  if (!program) return null;
  return deloadStatus(data, program, asOf);
}

/**
 * `blockPosition(programState, program, data?, asOf?)` → `{ weekInBlock, blockNumber,
 * weeksUntilDeload, isDeload }`; with `(week, blockWeeks)` it falls back to the positional rule.
 */
export function blockPosition(
  stateOrWeek: ProgramState | number,
  programOrBlockWeeks: Program | number,
  data?: Pick<UserData, "workouts" | "customExercises" | "profile" | "preferences">,
  asOf?: Timestamp,
): { weekInBlock: number | "deload"; blockNumber: number; weeksUntilDeload: number; isDeload: boolean; detail: string } {
  if (typeof stateOrWeek === "number" || typeof programOrBlockWeeks === "number") {
    const week = typeof stateOrWeek === "number" ? stateOrWeek : stateOrWeek.week;
    const bw = typeof programOrBlockWeeks === "number" ? programOrBlockWeeks : programOrBlockWeeks.blockWeeks;
    const p = positionFromWeek(week, bw);
    return { weekInBlock: p.isDeloadWeek ? "deload" : p.weekInBlock, blockNumber: p.block, weeksUntilDeload: p.isDeloadWeek || bw <= 0 ? 0 : bw - p.weekInBlock + 1, isDeload: p.isDeloadWeek, detail: "" };
  }
  if (!data || asOf == null) {
    const p = positionFromWeek(stateOrWeek.week, programOrBlockWeeks.blockWeeks);
    return { weekInBlock: p.isDeloadWeek ? "deload" : p.weekInBlock, blockNumber: p.block, weeksUntilDeload: p.isDeloadWeek ? 0 : programOrBlockWeeks.blockWeeks - p.weekInBlock + 1, isDeload: p.isDeloadWeek, detail: "" };
  }
  const st = deloadStatus({ ...data, programState: stateOrWeek }, programOrBlockWeeks, asOf);
  return { weekInBlock: st.weekInBlock, blockNumber: st.blockNumber, weeksUntilDeload: st.weeksUntilDeload, isDeload: st.isDeload, detail: st.detail };
}
