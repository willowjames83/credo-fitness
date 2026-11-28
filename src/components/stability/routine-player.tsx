"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, ChevronRight, Pause, Play, Volume2, VolumeX, X } from "lucide-react";
import { Button, ConfirmDialog, EmptyState, IconButton } from "@/components/ui";
import { cue, soundPreference, unlockAudio } from "@/components/cardio/cues";
import { PhaseRing } from "@/components/cardio/phase-ring";
import {
  formatClock,
  formatCountdown,
  useTicker,
  useWakeLock,
} from "@/components/cardio/player-hooks";
import { useHydrated } from "@/components/cardio/use-open-key";
import { create } from "@/data/repo";
import {
  buildSteps,
  progressFraction,
  routineDrillIds,
  stepLabel,
} from "@/domain/stability/player";
import {
  completedSteps,
  finishRun,
  nextStep,
  pauseRun,
  previousStep,
  resolveRun,
  resumeRun,
  runDurationS,
  runView,
  skipReady,
} from "@/domain/stability/runner";
import { cn } from "@/lib/cn";
import { DRILL_KIND_LABEL, KIND_LABEL, playerStore, type PlayerState } from "./player-state";
import { linkWarmupToActiveWorkout } from "./warmup-link";

const HUB = "/app/train/stability";
const TEAL = "var(--stability)";
const NEUTRAL = "var(--text-3)";

/** Full-screen guided player for a mobility routine or warm-up. */
export function RoutinePlayer() {
  const state = playerStore.useValue();
  const hydrated = useHydrated();
  if (!hydrated) return <div className="fixed inset-0 z-30 bg-bg" />;
  if (!state) {
    return (
      <div className="flex min-h-dvh items-center justify-center py-12">
        <EmptyState
          title="Nothing playing"
          body="Pick a routine or today's warm-up and the guided player runs here."
          action={<Button href={HUB}>Back to Stability</Button>}
        />
      </div>
    );
  }
  return <Player state={state} />;
}

function Player({ state }: { state: PlayerState }) {
  const router = useRouter();
  const sound = soundPreference.useValue();
  const steps = useMemo(() => buildSteps(state.routine), [state.routine]);
  const [confirmQuit, setConfirmQuit] = useState(false);

  const done0 = state.run.finishedAt !== null;
  const now = useTicker(!done0 && state.run.pausedAt === null);
  const run = resolveRun(state.run, steps, now);
  const view = runView(run, steps, now);
  const done = view.done;
  useWakeLock(!done);

  const set = (next: Partial<PlayerState>) => {
    const current = playerStore.get();
    if (current) playerStore.set({ ...current, ...next });
  };

  // Persist auto-advances so a reload resumes on the same step.
  useEffect(() => {
    if (run !== state.run) set({ run });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run.stepIndex, run.phase, run.finishedAt]);

  // Cues: a new drill or side begins, a get-ready countdown, the end.
  const lastKey = useRef<string | null>(null);
  const lastBeep = useRef<string | null>(null);
  useEffect(() => {
    const key = `${run.stepIndex}:${run.phase}:${done}`;
    if (lastKey.current !== null && lastKey.current !== key) {
      if (done) cue("finish", { title: `${state.routine.name} complete` });
      else if (run.phase === "active" && view.step?.kind === "timed")
        cue("change", { title: view.step.name, body: stepLabel(view.step) || undefined });
      else if (run.phase === "ready" || view.step?.kind === "reps")
        cue("countdown", view.step ? { title: `Next: ${view.step.name}` } : undefined);
    }
    lastKey.current = key;
    if (!done && view.remainingS !== null && run.pausedAt === null && run.phase === "active") {
      const left = Math.ceil(view.remainingS);
      const beep = `${run.stepIndex}:${left}`;
      if (left <= 3 && left >= 1 && lastBeep.current !== beep) {
        lastBeep.current = beep;
        cue("countdown");
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, run.stepIndex, run.phase, done]);

  // Save the session once, when the routine finishes.
  const saving = useRef(false);
  useEffect(() => {
    if (!done || state.savedId || saving.current) return;
    saving.current = true;
    const durationS = runDurationS(run, now);
    const kind = state.source === "warmup" ? "warmup" : state.routine.kind;
    void (async () => {
      const session = await create("mobilitySessions", {
        kind,
        startedAt: run.startedAt,
        durationS,
        routineName: state.routine.name,
        drillIds: routineDrillIds(state.routine),
        workoutId: null,
      });
      const linked = kind === "warmup" ? await linkWarmupToActiveWorkout(session.id) : null;
      set({ run, savedId: session.id, linkedWorkoutId: linked });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, state.savedId]);

  const leave = (href: string) => {
    playerStore.set(null);
    router.replace(href);
  };

  if (done) {
    return (
      <Complete
        state={state}
        durationS={runDurationS(run, now)}
        drills={routineDrillIds(state.routine).length}
        onLeave={leave}
      />
    );
  }

  const step = view.step!;
  const ready = run.phase === "ready";
  const paused = view.paused;
  const progress = progressFraction(steps, completedSteps(run, steps));
  const sideSet = stepLabel(step);
  const ringFraction = view.phaseS ? 1 - (view.remainingS ?? 0) / view.phaseS : 0;

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col overflow-y-auto bg-bg pt-safe text-text"
      data-testid="stability-player"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[50%]"
        style={{
          background: `linear-gradient(to bottom, color-mix(in srgb, ${ready ? NEUTRAL : TEAL} 12%, transparent), transparent)`,
        }}
      />
      <div className="relative mx-auto flex w-full max-w-[520px] flex-1 flex-col px-gutter pb-[calc(16px+var(--safe-bottom))]">
        <header className="flex h-14 items-center gap-2">
          <IconButton
            label="Stop routine"
            icon={<X />}
            round
            onClick={() => setConfirmQuit(true)}
          />
          <div className="min-w-0 flex-1 text-center">
            <p className="truncate text-15 font-semibold">{state.routine.name}</p>
            <p className="font-mono text-13 text-text-2">
              {run.stepIndex + 1} / {steps.length}
            </p>
          </div>
          <IconButton
            label={sound ? "Turn cue sounds off" : "Turn cue sounds on"}
            icon={sound ? <Volume2 /> : <VolumeX />}
            round
            aria-pressed={sound}
            onClick={() => {
              soundPreference.set(!sound);
              unlockAudio();
            }}
          />
        </header>
        <div
          className="h-1 overflow-hidden rounded-full bg-surface-2"
          role="progressbar"
          aria-label="Routine progress"
          aria-valuenow={Math.round(progress * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full bg-stability transition-[width] duration-300"
            style={{ width: `${progress * 100}%` }}
          />
        </div>

        <main className="flex flex-1 flex-col items-center justify-center gap-5 py-6 text-center">
          <div className="flex flex-col items-center gap-2">
            <p className="label-caps text-text-2" aria-live="polite" data-testid="player-phase">
              {paused ? "Paused" : ready ? "Get ready" : DRILL_KIND_LABEL[step.drillKind]}
            </p>
            <h1
              className="font-display display-tight text-44 text-balance"
              data-testid="drill-name"
            >
              {step.name}
            </h1>
            {sideSet ? (
              <p className="text-17 font-medium text-stability-ink" data-testid="side-set">
                {sideSet}
              </p>
            ) : null}
          </div>

          {step.kind === "timed" || ready ? (
            <PhaseRing
              fraction={ringFraction}
              color={ready ? NEUTRAL : TEAL}
              size="min(64vw, 260px)"
              thickness={7}
              dimmed={paused}
              label={ready ? "Get ready" : `${Math.ceil(view.remainingS ?? 0)} seconds left`}
            >
              <span
                role="timer"
                className={cn(
                  "font-mono font-medium leading-none tracking-tight tabular-nums text-[clamp(56px,17vw,88px)]",
                  (paused || ready) && "text-text-2",
                )}
                data-testid="step-clock"
              >
                {ready ? Math.ceil(view.remainingS ?? 0) : formatCountdown(view.remainingS ?? 0)}
              </span>
              <span className="mt-2 text-13 text-text-2">
                {ready
                  ? `then ${step.kind === "timed" ? formatClock(step.durationS ?? 0) : `${step.reps} reps`}`
                  : "hold"}
              </span>
            </PhaseRing>
          ) : (
            <div className="flex flex-col items-center">
              <span
                className="font-mono text-[clamp(72px,24vw,112px)] leading-none font-medium tracking-tight"
                data-testid="step-reps"
              >
                {step.reps}
              </span>
              <span className="mt-2 text-15 text-text-2">
                {step.reps === 1 ? "rep" : "reps"}
                {step.side ? " on this side" : ""}
              </span>
            </div>
          )}

          <ul className="flex max-w-[36ch] flex-col gap-2 text-left text-15">
            {step.cues.slice(0, 3).map((c, i) => (
              <li key={i} className={cn("flex gap-2.5", i === 0 ? "text-text" : "text-text-2")}>
                <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-stability" />
                {c}
              </li>
            ))}
          </ul>
        </main>

        <section className="flex flex-col gap-3">
          <p className="truncate text-center text-13 text-text-2" data-testid="up-next">
            {view.next ? (
              <>
                Up next: {view.next.name}
                {view.next.side ? ` · ${view.next.side}` : ""}
              </>
            ) : (
              "Last one"
            )}
          </p>
          <div className="grid grid-cols-[1fr_1.6fr_1fr] gap-3">
            <Button
              variant="secondary"
              size="lg"
              className="h-15"
              aria-label="Previous"
              disabled={run.stepIndex === 0}
              onClick={() => set({ run: previousStep(run, steps, Date.now()) })}
            >
              <ChevronLeft className="size-6" />
            </Button>
            {step.kind === "reps" && !ready ? (
              <Button
                variant="ember"
                size="lg"
                className="h-15"
                leadingIcon={<Check />}
                onClick={() => {
                  unlockAudio();
                  set({ run: nextStep(run, steps, Date.now()) });
                }}
              >
                Done
              </Button>
            ) : (
              <Button
                variant={paused ? "ember" : "primary"}
                size="lg"
                className="h-15"
                leadingIcon={paused ? <Play /> : <Pause />}
                onClick={() => {
                  unlockAudio();
                  const t = Date.now();
                  set({ run: paused ? resumeRun(run, t) : pauseRun(run, steps, t) });
                }}
              >
                {paused ? "Resume" : "Pause"}
              </Button>
            )}
            <Button
              variant="secondary"
              size="lg"
              className="h-15"
              aria-label={ready ? "Start now" : "Next"}
              onClick={() =>
                set({
                  run: ready ? skipReady(run, steps, Date.now()) : nextStep(run, steps, Date.now()),
                })
              }
            >
              <ChevronRight className="size-6" />
            </Button>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={confirmQuit}
        onOpenChange={setConfirmQuit}
        title="Stop this routine?"
        description="Finish now to save what you did, or discard it."
        confirmLabel="Finish and save"
        cancelLabel="Keep going"
        onConfirm={() => set({ run: finishRun(run, steps, Date.now()) })}
      />
    </div>
  );
}

function Complete({
  state,
  durationS,
  drills,
  onLeave,
}: {
  state: PlayerState;
  durationS: number;
  drills: number;
  onLeave: (href: string) => void;
}) {
  const warmup = state.source === "warmup";
  return (
    <div
      className="fixed inset-0 z-30 flex flex-col overflow-y-auto bg-bg pt-safe text-text"
      data-testid="routine-complete"
    >
      <div className="mx-auto flex w-full max-w-[460px] flex-1 flex-col items-center justify-center gap-8 px-gutter py-10 text-center">
        <span className="flex size-20 animate-rise items-center justify-center rounded-full bg-stability-tint text-stability-ink">
          <Check className="size-9" strokeWidth={2.25} />
        </span>
        <div className="flex flex-col gap-2">
          <p className="label-caps text-text-2">
            {KIND_LABEL[warmup ? "warmup" : state.routine.kind]} complete
          </p>
          <h1 className="font-display display-tight text-44 text-balance">{state.routine.name}</h1>
          <p className="text-15 text-text-2">
            {state.linkedWorkoutId
              ? "Linked to your workout in progress."
              : warmup
                ? "Your body is ready. Start your workout within 45 minutes and it counts as warmed up."
                : "Saved to your stability practice."}
          </p>
        </div>
        <dl className="grid w-full grid-cols-2 gap-3">
          <div className="rounded-card border border-border bg-surface p-4">
            <dt className="label-caps text-text-2">Time</dt>
            <dd className="mt-1 font-mono text-30 font-medium">{formatClock(durationS)}</dd>
          </div>
          <div className="rounded-card border border-border bg-surface p-4">
            <dt className="label-caps text-text-2">Drills</dt>
            <dd className="mt-1 font-mono text-30 font-medium">{drills}</dd>
          </div>
        </dl>
        <div className="flex w-full flex-col gap-2">
          {warmup && !state.linkedWorkoutId ? (
            <>
              <Button
                variant="ember"
                size="lg"
                block
                disabled={!state.savedId}
                onClick={() => onLeave("/app/train/session?start=next")}
              >
                Start workout
              </Button>
              <Button
                variant="ghost"
                size="lg"
                block
                disabled={!state.savedId}
                onClick={() => onLeave(HUB)}
              >
                Not now
              </Button>
            </>
          ) : state.linkedWorkoutId ? (
            <Button
              variant="ember"
              size="lg"
              block
              disabled={!state.savedId}
              onClick={() => onLeave("/app/train/session")}
            >
              Back to workout
            </Button>
          ) : (
            <Button
              variant="primary"
              size="lg"
              block
              disabled={!state.savedId}
              onClick={() => onLeave(HUB)}
            >
              Done
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
