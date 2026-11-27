/**
 * Timestamp-driven state for the guided routine player. The UI stores a `RoutineRun` (it
 * survives reloads) and asks `resolveRun` where the routine is now: timed steps count down and
 * auto-advance after a short "get ready" beat, rep steps wait for a tap. Because everything is
 * derived from timestamps, a phone that slept through three timed steps wakes up on the right one.
 */
import type { Timestamp } from "../types";
import type { PlayerStep } from "./player";

/** Seconds of "get ready" before a timed step of a new drill. */
export const READY_S = 5;
/** Shorter beat between sides or sets of the same drill. */
export const SWITCH_READY_S = 3;

export interface RoutineRun {
  startedAt: Timestamp;
  stepIndex: number;
  /** `ready`: the get-ready beat before a timed step. `active`: the step itself. */
  phase: "ready" | "active";
  /** When the current phase started, shifted forward by any pause within it. */
  phaseStartedAt: Timestamp;
  pausedAt: Timestamp | null;
  /** Total milliseconds paused over the whole run (for the actual duration). */
  pausedMs: number;
  finishedAt: Timestamp | null;
}

export function readySecondsFor(steps: readonly PlayerStep[], index: number): number {
  const step = steps[index];
  if (!step || step.kind !== "timed") return 0;
  const prev = steps[index - 1];
  return prev && prev.drillId === step.drillId ? SWITCH_READY_S : READY_S;
}

function enter(
  steps: readonly PlayerStep[],
  index: number,
  at: Timestamp,
  run: RoutineRun,
): RoutineRun {
  if (index >= steps.length)
    return {
      ...run,
      stepIndex: steps.length - 1,
      phase: "active",
      phaseStartedAt: at,
      finishedAt: at,
    };
  const ready = readySecondsFor(steps, index) > 0;
  return {
    ...run,
    stepIndex: index,
    phase: ready ? "ready" : "active",
    phaseStartedAt: at,
    finishedAt: null,
  };
}

export function startRun(steps: readonly PlayerStep[], now: Timestamp): RoutineRun {
  const base: RoutineRun = {
    startedAt: now,
    stepIndex: 0,
    phase: "active",
    phaseStartedAt: now,
    pausedAt: null,
    pausedMs: 0,
    finishedAt: null,
  };
  if (steps.length === 0) return { ...base, finishedAt: now };
  return enter(steps, 0, now, base);
}

/** Advances through every phase whose time has run out by `now`. Paused and rep steps hold. */
export function resolveRun(
  run: RoutineRun,
  steps: readonly PlayerStep[],
  now: Timestamp,
): RoutineRun {
  if (run.finishedAt !== null || run.pausedAt !== null) return run;
  let r = run;
  for (let guard = 0; guard < steps.length * 2 + 2; guard++) {
    const step = steps[r.stepIndex];
    if (!step) return { ...r, finishedAt: r.phaseStartedAt };
    if (r.phase === "ready") {
      const end = r.phaseStartedAt + readySecondsFor(steps, r.stepIndex) * 1000;
      if (now < end) return r;
      r = { ...r, phase: "active", phaseStartedAt: end };
      continue;
    }
    if (step.kind === "reps") return r;
    const end = r.phaseStartedAt + (step.durationS ?? 0) * 1000;
    if (now < end) return r;
    r = enter(steps, r.stepIndex + 1, end, r);
    if (r.finishedAt !== null) return r;
  }
  return r;
}

export interface RunView {
  step: PlayerStep | null;
  phase: RoutineRun["phase"];
  /** Seconds left in the current phase (ready beat or timed step); null for a rep step. */
  remainingS: number | null;
  /** Length of the current phase in seconds; null for a rep step. */
  phaseS: number | null;
  next: PlayerStep | null;
  paused: boolean;
  done: boolean;
}

export function runView(run: RoutineRun, steps: readonly PlayerStep[], now: Timestamp): RunView {
  const step = steps[run.stepIndex] ?? null;
  const done = run.finishedAt !== null;
  const at = run.pausedAt ?? now;
  let phaseS: number | null = null;
  if (step && !done) {
    if (run.phase === "ready") phaseS = readySecondsFor(steps, run.stepIndex);
    else if (step.kind === "timed") phaseS = step.durationS ?? 0;
  }
  const remainingS =
    phaseS === null ? null : Math.max(0, phaseS - (at - run.phaseStartedAt) / 1000);
  return {
    step,
    phase: run.phase,
    remainingS,
    phaseS,
    next: steps[run.stepIndex + 1] ?? null,
    paused: run.pausedAt !== null,
    done,
  };
}

/** Moves to the next step (finishing on the last one). */
export function nextStep(
  run: RoutineRun,
  steps: readonly PlayerStep[],
  now: Timestamp,
): RoutineRun {
  const r = resolveRun(run, steps, now);
  if (r.finishedAt !== null) return r;
  return {
    ...enter(steps, r.stepIndex + 1, now, r),
    pausedAt: null,
    pausedMs: r.pausedMs + pausedSoFar(r, now),
  };
}

/** Moves back one step (or restarts the first). */
export function previousStep(
  run: RoutineRun,
  steps: readonly PlayerStep[],
  now: Timestamp,
): RoutineRun {
  const r = resolveRun(run, steps, now);
  const index = Math.max(0, (r.finishedAt !== null ? steps.length : r.stepIndex) - 1);
  return {
    ...enter(steps, index, now, r),
    pausedAt: null,
    pausedMs: r.pausedMs + pausedSoFar(r, now),
  };
}

/** Skips the get-ready beat. */
export function skipReady(
  run: RoutineRun,
  steps: readonly PlayerStep[],
  now: Timestamp,
): RoutineRun {
  const r = resolveRun(run, steps, now);
  if (r.phase !== "ready" || r.pausedAt !== null) return r;
  return { ...r, phase: "active", phaseStartedAt: now };
}

function pausedSoFar(run: RoutineRun, now: Timestamp): number {
  return run.pausedAt === null ? 0 : Math.max(0, now - run.pausedAt);
}

export function pauseRun(
  run: RoutineRun,
  steps: readonly PlayerStep[],
  now: Timestamp,
): RoutineRun {
  const r = resolveRun(run, steps, now);
  if (r.pausedAt !== null || r.finishedAt !== null) return r;
  return { ...r, pausedAt: now };
}

export function resumeRun(run: RoutineRun, now: Timestamp): RoutineRun {
  if (run.pausedAt === null) return run;
  const paused = Math.max(0, now - run.pausedAt);
  return {
    ...run,
    pausedAt: null,
    pausedMs: run.pausedMs + paused,
    phaseStartedAt: run.phaseStartedAt + paused,
  };
}

/** Finishes the run now (ending early). */
export function finishRun(
  run: RoutineRun,
  steps: readonly PlayerStep[],
  now: Timestamp,
): RoutineRun {
  const r = resolveRun(run, steps, now);
  if (r.finishedAt !== null) return r;
  return { ...r, pausedAt: null, pausedMs: r.pausedMs + pausedSoFar(r, now), finishedAt: now };
}

/** Seconds actually spent, excluding pauses. */
export function runDurationS(run: RoutineRun, now: Timestamp): number {
  const end = run.finishedAt ?? run.pausedAt ?? now;
  return Math.max(0, Math.round((end - run.startedAt - run.pausedMs) / 1000));
}

/** Steps completed so far (all of them once finished). */
export function completedSteps(run: RoutineRun, steps: readonly PlayerStep[]): number {
  return run.finishedAt !== null ? steps.length : run.stepIndex;
}
