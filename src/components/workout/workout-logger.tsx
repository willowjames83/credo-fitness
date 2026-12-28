"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  ChevronDown,
  Ellipsis,
  ListChecks,
  ListOrdered,
  NotebookPen,
  Plus,
  SkipForward,
  Timer,
  Trash2,
  Weight,
  ArrowUp,
  ArrowDown,
  X,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/toast";
import { useUserData } from "@/data/hooks";
import { newId, now } from "@/data/repo";
import { useNow, useUnits } from "@/lib/app-hooks";
import { swapsFor, answerReserve, applyReadiness, asksForEffort, asksForReserve, isFindingWeight, reserveKnown, reserveMessage, liftMeasure, isLoggedAfter, liveSetFlags, recordBaseline, autoregulateExercise, deloadStatus, exerciseNote, exercisePreferences, getExercise, isBarbellLoaded, formatMass, isLive, isMetcon, layoffState, swapExercise, type Id, type Readiness, type SessionWindow, type Workout, type WorkoutExercise, ladderMove } from "@/domain";
import {
  addSet,
  completeSet,
  elapsedSeconds,
  firstOpenExercise,
  focusAfterSet,
  insertExercises,
  makeWorkoutExercise,
  moveExercise,
  nextSetIndex,
  previousPerformance,
  removeExercise,
  removeSet,
  setExerciseNotes,
  setExerciseRir,
  setSkipped,
  partnerRestS,
  supersetBlock,
  supersetLabels,
  uncompleteSet,
  updateSet,
  workoutProgress,
  type SetPatch,
} from "@/domain/engine/logging";
import { adjustRest, formatClock, setRestLength, startRest } from "@/domain/engine/rest-timer";
import { cn } from "@/lib/cn";
import { ExerciseCard, type LiveHint } from "./exercise-card";
import { BlockNote } from "./block-note";
import { useAskReadiness, usePerSetRir } from "./logger-prefs";
import { PairStrip } from "./pair-strip";
import { useExercisePages } from "./use-exercise-pages";
import { ExerciseHistorySheet } from "./exercise-history-sheet";
import { WorkoutOverviewSheet } from "./workout-overview-sheet";
import { ReadinessCard } from "./readiness-card";
import { ExerciseInfoSheet } from "./exercise-info-sheet";
import { primeAudio } from "./feedback";
import { ActionSheet, NotesSheet, PickExerciseSheet, ReorderSheet } from "./logger-sheets";
import { PlateSheet } from "./plate-sheet";
import { RestChip, RestControls, RestSettingsSheet, useRestTimer } from "./rest-timer";
import { SessionDateSheet, fmtPastDay } from "./session-date-sheet";
import { ReservePrompt, RirPrompt } from "./rir-prompt";
import { restText } from "./format";
import { discardWorkout, finishWorkout, saveActive } from "./session-store";
import { useKeyboardOpen } from "./use-keyboard-open";
import { useWakeLock } from "./use-wake-lock";

type SheetName = "menu" | "actions" | "swap" | "add" | "plates" | "info" | "history" | "overview" | "reorder" | "notes" | "exerciseNotes" | "rest" | null;

/**
 * Persist every change: local state is the source of truth for the screen (instant), and the
 * latest version is written to IndexedDB right behind it (coalesced, in order).
 */
function useWorkoutState(initial: Workout, stored: Workout | undefined) {
  const [workout, setWorkout] = useState(initial);
  const latest = useRef(initial);
  const pending = useRef<Workout | null>(null);
  const writing = useRef<Promise<void> | null>(null);
  /** `updatedAt` of the newest version this screen wrote or adopted. */
  const known = useRef(initial.updatedAt);
  /** Finished or discarded somewhere else (another tab, another device, an earlier Finish). */
  const [closed, setClosed] = useState<"finished" | "discarded" | null>(null);
  const seen = useRef(false);
  /** Set while this screen finishes or discards, so its own close is not mistaken for another's. */
  const leaving = useRef(false);

  const flush = useCallback((): Promise<void> => {
    if (writing.current) return writing.current;
    const run = (async () => {
      try {
        while (pending.current && !leaving.current) {
          const next = pending.current;
          pending.current = null;
          const r = await saveActive(next);
          if ("closed" in r) {
            pending.current = null;
            setClosed(r.closed);
            return;
          }
          known.current = Math.max(known.current, r.saved.updatedAt);
        }
      } catch {
        toast({ title: "Could not save the last change", description: "It will be retried with your next edit.", type: "error" });
      } finally {
        writing.current = null;
      }
    })();
    writing.current = run;
    return run;
  }, []);

  const commit = useCallback(
    (fn: (w: Workout) => Workout) => {
      if (closed) return;
      const next = fn(latest.current);
      if (next === latest.current) return;
      latest.current = next;
      setWorkout(next);
      pending.current = next;
      void flush();
    },
    [flush, closed],
  );

  // A newer version saved elsewhere (a second tab, or sync from another device) replaces this
  // screen's copy, so the next edit here never overwrites it with a stale one.
  /* eslint-disable react-hooks/set-state-in-effect -- adopts an external (IndexedDB) change */
  useEffect(() => {
    if (leaving.current) return;
    if (!stored) {
      if (seen.current) setClosed("discarded");
      return;
    }
    seen.current = true;
    if (stored.status !== "active") {
      setClosed("finished");
      return;
    }
    if (stored.updatedAt > known.current && !pending.current && !writing.current) {
      known.current = stored.updatedAt;
      latest.current = stored;
      setWorkout(stored);
    }
  }, [stored]);
  /* eslint-enable react-hooks/set-state-in-effect */

  /** Wait for every edit to be written (before finishing), then stop writing. */
  const settle = useCallback(async () => {
    await flush();
    leaving.current = true;
  }, [flush]);

  const resume = useCallback(() => {
    leaving.current = false;
  }, []);

  return { workout, commit, latest, closed, settle, resume };
}

export function WorkoutLogger({ initial, onFinished }: { initial: Workout; onFinished: (w: Workout) => void }) {
  const router = useRouter();
  const { data } = useUserData();
  const { mass: unit } = useUnits();
  const stored = useMemo(() => data.workouts.find((w) => w.id === initial.id), [data.workouts, initial.id]);
  const { workout, commit, latest, closed, settle, resume } = useWorkoutState(initial, stored);
  const clock = useNow(1000);
  const keyboard = useKeyboardOpen();
  useWakeLock(true);

  const custom = data.customExercises;
  const defOf = useCallback((id: Id) => getExercise(id, custom), [custom]);
  const nameOf = (weId: Id | null | undefined) => {
    const e = latest.current.exercises.find((x) => x.id === weId);
    return e ? (getExercise(e.exerciseId, custom)?.name ?? "Next exercise") : null;
  };

  const [focusId, setFocusId] = useState<Id | null>(() => {
    const i = firstOpenExercise(initial);
    return initial.exercises[i >= 0 ? i : 0]?.id ?? null;
  });
  const [selectedSetId, setSelectedSetId] = useState<Id | null>(null);
  const [hints, setHints] = useState<Record<Id, LiveHint | null>>({});
  const [askReadiness] = useAskReadiness();
  const [perSetRir] = usePerSetRir();
  const [readinessSkipped, setReadinessSkipped] = useState(false);
  const [railOpen, setRailOpen] = useState(false);
  const [restOpen, setRestOpen] = useState(false);
  const [readinessUndo, setReadinessUndo] = useState<{ exercises: WorkoutExercise[]; before: number; after: number } | null>(null);
  /** The effort question on screen: about a set while a lift's weight is being found, else the exercise. */
  const [rirFor, setRirFor] = useState<{ exId: Id; setId: Id | null } | null>(null);
  /** Lifts whose "how many more?" was waved away: not asked again this session. */
  const [reserveSkipped, setReserveSkipped] = useState<ReadonlySet<Id>>(new Set());
  const [sheet, setSheet] = useState<SheetName>(null);
  const [plateKg, setPlateKg] = useState(0);
  const [confirm, setConfirm] = useState<"finish" | "discard" | "remove" | null>(null);
  // "When was it?": the date, start and length a session is finished with.
  const [dating, setDating] = useState(false);
  // Started after the fact ("Log a past workout"): no rest timer, and Finish asks when it was.
  const past = isLoggedAfter(initial);

  const dockRef = useRef<HTMLDivElement>(null);
  const [rest, setRest] = useRestTimer(initial.id, (t) => {
    const n = nameOf(t.nextExerciseId);
    return n;
  });

  const list = workout.exercises;
  const focusIndex = Math.max(0, list.findIndex((e) => e.id === focusId));
  const focused = list[focusIndex] ?? null;
  const focusedDef = focused ? defOf(focused.exerciseId) : undefined;
  const labels = useMemo(() => supersetLabels(list), [list]);
  const progress = workoutProgress(workout);
  const allDone = list.length > 0 && progress.pendingSets === 0;

  const program = useMemo(() => data.programs.find((p) => p.id === workout.programId && isLive(p)) ?? null, [data.programs, workout.programId]);
  const layoff = useMemo(() => (program ? layoffState(data.workouts, workout.startedAt, program.days.length) : null), [data.workouts, program, workout.startedAt]);

  // The set being edited: an explicit choice, else the next one to do.
  const autoSet = focused ? focused.sets[nextSetIndex(focused)] ?? null : null;
  const selectedSet = (focused?.sets.find((s) => s.id === selectedSetId) ?? autoSet) || null;

  const previous = useMemo(
    () => (focused ? previousPerformance(data.workouts, focused.exerciseId, workout.id) : null),
    [data.workouts, focused, workout.id],
  );

  // What a set must beat to be a record: the log before this session (records match the summary's).
  const baseline = useMemo(
    () => (focused ? recordBaseline(data, focused.exerciseId, { before: workout.startedAt, excludeWorkoutId: workout.id }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the exercise, not each edit of it
    [data.workouts, data.benchmarkResults, focused?.exerciseId, workout.startedAt, workout.id],
  );
  const flags = useMemo(
    () =>
      focused && baseline
        ? liveSetFlags(focused, { tracking: focusedDef?.tracking, measure: liftMeasure(focusedDef), baseline, previous: previous?.sets ?? null })
        : undefined,
    [focused, focusedDef, baseline, previous],
  );

  const focusExercise = (id: Id | null) => {
    setFocusId(id);
    setSelectedSetId(null);
  };
  const pageRef = useRef<HTMLDivElement>(null);
  const pageGestures = useExercisePages(pageRef, focusIndex, focused?.id ?? null, (step) => {
    const to = list[focusIndex + step];
    if (to) focusExercise(to.id);
  });

  // ───────────── actions ─────────────

  function completeSelected() {
    if (!focused || !selectedSet) return;
    primeAudio();
    const ex = focused;
    const set = selectedSet;
    if (set.completedAt) {
      setSelectedSetId(null);
      return;
    }
    const t = now();
    let next = completeSet(latest.current, ex.id, set.id, t);
    commit(() => next);
    next = latest.current;
    const updated = next.exercises.find((e) => e.id === ex.id)!;
    const tracking = focusedDef?.tracking;
    if (set.kind === "working" && (tracking === "weight_reps" || tracking === "bodyweight_reps")) {
      setHints((h) => ({ ...h, [ex.id]: liveAutoregulation(updated, set.id) }));
      next = latest.current;
    }
    if (set.kind === "working") {
      askEffort(next.exercises.find((e) => e.id === ex.id)!, set.id);
      next = latest.current;
    }
    const f = focusAfterSet(next, ex.id, set.id);
    setSelectedSetId(null);
    // The next exercise's card and set are revealed by `useRevealActiveSet`.
    if (f.exerciseId && f.exerciseId !== ex.id) setFocusId(f.exerciseId);
    // A session typed in after the fact has no rests to time.
    const auto = (data.preferences?.autoStartRestTimer ?? true) && !past;
    if (auto && f.exerciseId && f.restS > 0) {
      setRest(startRest(t, f.restS, { exerciseId: ex.id, nextExerciseId: f.exerciseId, partner: f.partner }));
    } else if (!f.exerciseId || f.restS === 0) {
      // Nothing left, or a metcon moving straight on: a rest still running is over.
      setRest(null);
    }
  }

  /**
   * After a working set: while the lift's weight is being found, how many more reps there were
   * (corrects the sets to come); otherwise, after the last set, how the exercise felt.
   */
  function askEffort(ex: WorkoutExercise, setId: Id) {
    const set = ex.sets.find((x) => x.id === setId)!;
    const finding = !reserveSkipped.has(ex.id) && isFindingWeight(ex, { workouts: data.workouts, workout, def: focusedDef, layoff });
    if (finding && asksForReserve(ex, setId)) {
      const known = reserveKnown(set);
      if (known == null) setRirFor({ exId: ex.id, setId });
      else applyReserve(ex.id, setId, known);
      return;
    }
    const answered = finding && ex.sets.some((x) => x.kind === "working" && x.rir != null);
    if (!answered && asksForEffort(ex, focusedDef?.tracking)) setRirFor({ exId: ex.id, setId: null });
  }

  /** Correct the sets to come from the reps a set had left. Applied immediately, undoable. */
  function applyReserve(exId: Id, setId: Id, rir: number) {
    const ex = latest.current.exercises.find((e) => e.id === exId);
    const def = ex ? defOf(ex.exerciseId) : undefined;
    if (!ex || !def) return;
    const o = answerReserve(ex, setId, rir, { def, unit });
    commit((w) => ({ ...w, exercises: w.exercises.map((e) => (e.id === exId ? o.exercise : e)) }));
    const message = reserveMessage(o, { unit, perHand: def.perSide });
    if (!message) return;
    const moved = o.result === "up" || o.result === "down";
    const undo = moved ? Object.fromEntries(ex.sets.filter((x) => !x.completedAt && x.kind === "working").map((x) => [x.id, x.massKg])) : undefined;
    setHints((h) => ({ ...h, [exId]: { tone: moved ? (o.result as "up" | "down") : "info", message, undo } }));
  }

  /**
   * The engine reacts to the set just logged: it may raise or lower the next set right away (and
   * recompute back-offs from an actual top set). Applied immediately, undoable.
   */
  function liveAutoregulation(updated: WorkoutExercise, setId: Id): LiveHint | null {
    const r = autoregulateExercise(updated, setId, { def: focusedDef, unit });
    const later = (e: WorkoutExercise) => e.sets.filter((x) => !x.completedAt && x.kind === "working");
    if ((r.hint.action === "increase" || r.hint.action === "reduce") && later(updated).length > 0) {
      const undo = Object.fromEntries(later(updated).map((x) => [x.id, x.massKg]));
      const changed = later(r.exercise).some((x) => undo[x.id] !== x.massKg);
      if (!changed) return null;
      commit((w) => ({ ...w, exercises: w.exercises.map((e) => (e.id === updated.id ? { ...e, sets: r.exercise.sets } : e)) }));
      const kg = later(r.exercise)[0]!.massKg;
      const up = r.hint.action === "increase";
      const topSet = r.hint.message.startsWith("Top set");
      const load = `${formatMass(kg, unit)}${focusedDef?.perSide ? " / hand" : ""}`;
      const message = topSet
        ? `Top set moved ${up ? "better" : "worse"} than planned — back-offs ${up ? "up" : "down"} to ${load}`
        : up
          ? `Felt easy — next set ${load}`
          : `Tough set — next set ${load}`;
      return { tone: up ? "up" : "down", message, undo };
    }
    if (r.hint.action === "increase_next_session") return { tone: "info", message: "Beat the top of the range — the load goes up next session." };
    return null;
  }

  function undoHint(exId: Id) {
    const h = hints[exId];
    if (!h?.undo) return;
    const undo = h.undo;
    commit((w) => ({
      ...w,
      exercises: w.exercises.map((e) => (e.id === exId ? { ...e, sets: e.sets.map((x) => (undo[x.id] != null && !x.completedAt ? { ...x, massKg: undo[x.id]! } : x)) } : e)),
    }));
    setHints((hs) => ({ ...hs, [exId]: null }));
  }

  function answerReadiness(r: Readiness) {
    const before = latest.current;
    const count = (w: Workout) => w.exercises.reduce((a, e) => a + e.sets.filter((x) => x.kind === "working").length, 0);
    commit((w) => applyReadiness(w, r, { data, now: now() }));
    if (r === "low") setReadinessUndo({ exercises: before.exercises, before: count(before), after: count(latest.current) });
    else toast({ title: r === "great" ? "Great — session as planned" : "Session as planned", type: "success" });
  }

  function changeSet(setId: Id, patch: SetPatch, cascade: boolean) {
    if (!focused) return;
    commit((w) => updateSet(w, focused.id, setId, patch, { cascade }));
  }

  // Finished or discarded somewhere else: leave this copy instead of editing a closed workout.
  useEffect(() => {
    if (!closed) return;
    setRest(null);
    if (closed === "finished" && stored) {
      toast("This workout was finished in another window");
      onFinished(stored);
    } else {
      toast("This workout was discarded in another window");
      router.replace("/app/train");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closed]);

  async function doFinish(window?: SessionWindow) {
    setRest(null);
    await settle();
    if (workoutProgress(latest.current).completedSets === 0) {
      // Nothing logged: nothing to save, and the plan stays on this day.
      await discardWorkout(latest.current);
      toast("Nothing was checked off, so nothing was saved");
      router.replace("/app/train");
      return;
    }
    try {
      const done = await finishWorkout(latest.current, data, window);
      onFinished(done);
    } catch {
      resume();
      toast({ title: "Could not finish the workout", type: "error" });
    }
  }

  /** Finish: a session logged after the fact asks when it was; a live one confirms first. */
  function askFinish() {
    if (past && progress.completedSets > 0) setDating(true);
    else setConfirm("finish");
  }

  async function doDiscard() {
    setRest(null);
    await settle();
    await discardWorkout(latest.current);
    toast("Workout discarded");
    router.replace("/app/train");
  }

  function swapTo(exerciseId: Id) {
    if (!focused) return;
    const t = now();
    commit((w) => swapExercise(w, focused.id, exerciseId, { data, now: t, newId }));
    setHints((h) => ({ ...h, [focused.id]: null }));
    setSelectedSetId(null);
    toast({ title: `Swapped to ${defOf(exerciseId)?.name ?? "new exercise"}`, type: "success" });
  }

  function addExercise(exerciseId: Id) {
    const t = now();
    const we = makeWorkoutExercise(data, exerciseId, { now: t, newId, bodyMassKg: workout.bodyMassKg });
    commit((w) => insertExercises(w, [we]));
    focusExercise(we.id);
  }

  // ───────────── derived UI bits ─────────────

  const prefs = useMemo(() => exercisePreferences(data), [data]);
  const inWorkout = useMemo(() => new Set(list.map((e) => e.exerciseId)), [list]);
  const alternatives = useMemo(() => {
    if (!focused || !focusedDef) return [];
    const gym = data.gymProfiles.find((g) => g.id === (workout.gymProfileId ?? data.preferences?.activeGymProfileId));
    return swapsFor(focused, focusedDef, {
      equipment: gym?.equipment,
      exclude: [...inWorkout],
      favorites: prefs.favorites,
      avoid: prefs.avoid,
      excludeMuscles: data.preferences?.excludeMuscles,
      custom,
      limit: 8,
    });
  }, [focused, focusedDef, data.gymProfiles, data.preferences, workout.gymProfileId, inWorkout, prefs, custom]);

  const pair = focused ? supersetBlock(list, focusIndex) : [];
  const partners = pair.length > 1 ? pair.filter((i) => i !== focusIndex).map((i) => defOf(list[i]!.exerciseId)?.name ?? "") : [];
  const restLine = (() => {
    if (pair.length < 2 || !focused) return null;
    const pos = pair.indexOf(focusIndex);
    if (pos < pair.length - 1) {
      const nextLabel = labels.get(list[pair[pos + 1]!]!.id) ?? "the partner";
      const s = partnerRestS(focused);
      return s > 0 ? `${restText(s)} to ${nextLabel}` : `Straight to ${nextLabel}`;
    }
    return `Rest ${restText(focused.target.restS)} after the round`;
  })();

  const restNext = rest ? nextSetText(rest.nextExerciseId) : null;
  function nextSetText(weId: Id | null | undefined): string | null {
    const e = list.find((x) => x.id === weId);
    if (!e) return null;
    const n = defOf(e.exerciseId)?.name ?? "Next exercise";
    const i = nextSetIndex(e);
    if (i < 0) return n;
    const s = e.sets[i]!;
    const workingIdx = e.sets.filter((x) => x.kind === "working").indexOf(s);
    if (rest && e.id === rest.exerciseId) return s.kind === "warmup" ? "Warm-up next" : `Set ${workingIdx + 1} next`;
    const tag = labels.get(e.id);
    return `Next: ${tag ? `${tag} ` : ""}${n}`;
  }

  const selectedLabel = (() => {
    if (!focused || !selectedSet) return null;
    if (selectedSet.completedAt) return "Done editing";
    if (selectedSet.kind === "warmup") return "Complete warm-up";
    const working = focused.sets.filter((s) => s.kind === "working");
    return `Complete ${isMetcon(focused) ? "round" : "set"} ${working.indexOf(selectedSet) + 1} of ${working.length}`;
  })();

  const rirExercise = list.find((e) => e.id === rirFor?.exId) ?? null;
  const reserveSets = rirExercise && rirFor?.setId ? rirExercise.sets.filter((x) => x.kind === "working") : null;
  const reserveSet = reserveSets?.find((x) => x.id === rirFor?.setId && x.completedAt) ?? null;
  const question =
    rirExercise && reserveSets && reserveSet ? (
      <ReservePrompt
        name={defOf(rirExercise.exerciseId)?.name ?? "this lift"}
        set={reserveSets.indexOf(reserveSet) + 1}
        onAnswer={(rir) => {
          applyReserve(rirExercise.id, reserveSet.id, rir);
          setRirFor(null);
        }}
        onSkip={() => {
          setReserveSkipped((s) => new Set(s).add(rirExercise.id));
          setRirFor(null);
        }}
      />
    ) : rirExercise && !rirFor?.setId ? (
      <RirPrompt
        name={defOf(rirExercise.exerciseId)?.name ?? "that"}
        target={rirExercise.sets.filter((x) => x.kind === "working").at(-1)?.targetRir ?? null}
        onAnswer={(rir) => {
          commit((w) => setExerciseRir(w, rirExercise.id, rir));
          setRirFor(null);
        }}
        onSkip={() => setRirFor(null)}
      />
    ) : null;
  const block = useMemo(() => (program ? deloadStatus(data, program, workout.startedAt) : null), [data, program, workout.startedAt]);
  const programDay = program?.days.find((d) => d.id === workout.programDayId);
  const fresh = progress.completedSets === 0;
  const showReadiness = askReadiness && !readinessSkipped && fresh && !!workout.programId && workout.readiness == null;
  const elapsed = elapsedSeconds(workout.startedAt, clock);
  const restShown = !!rest && restOpen;
  const dockHeight = useRevealActiveSet(dockRef, [focused?.id, selectedSet?.id, !!rest, restShown, rirFor?.exId, rirFor?.setId, !!readinessUndo, showReadiness, keyboard]);

  return (
    // Room under the content for the dock (the primary action), measured, so nothing sits under it.
    <div style={{ paddingBottom: `calc(${Math.max(dockHeight, 96)}px + 24px)` }}>
      {/* Header */}
      <header data-logger-header className="sticky top-0 z-30 -mx-gutter border-b border-border bg-bg/90 px-gutter pt-safe backdrop-blur-xl backdrop-saturate-150 lg:-mx-8 lg:px-8">
        <div className="flex h-14 items-center gap-1">
          <IconButton label="Minimise workout" icon={<ChevronDown />} href="/app/train" className="-ml-2.5" />
          <div className="min-w-0 flex-1 px-1">
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => setSheet("overview")}
              className="flex max-w-full items-center gap-1 text-left text-15 font-semibold text-text [@media(max-height:640px)]:hidden"
              data-testid="logger-overview"
            >
              <span className="truncate">{workout.name}</span>
              <ChevronDown aria-hidden className="size-4 shrink-0 text-text-3" />
              <span className="sr-only">: workout overview</span>
            </button>
            {/* Short screens: the rail folds away and the current exercise names the header instead. */}
            {focused ? (
              <button
                type="button"
                aria-expanded={railOpen}
                aria-controls="logger-rail"
                onClick={() => setRailOpen((o) => !o)}
                className="hidden max-w-full items-center gap-1 text-left text-15 font-semibold text-text [@media(max-height:640px)]:flex"
                data-testid="logger-current-exercise"
              >
                <span className="truncate">
                  <span className="font-mono text-13 text-text-2">{labels.get(focused.id) ?? list.indexOf(focused) + 1}</span>{" "}
                  {defOf(focused.exerciseId)?.name ?? "Exercise"}
                </span>
                <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-text-3 transition-transform duration-150 motion-reduce:transition-none max-[359px]:hidden", railOpen && "rotate-180")} />
              </button>
            ) : null}
            <p className="truncate font-mono text-13 text-text-2" aria-label={past ? `Logged for ${fmtPastDay(workout.startedAt, clock)}` : `Elapsed ${formatClock(elapsed)}`}>
              {past ? <span className="font-sans">{fmtPastDay(workout.startedAt, clock)}</span> : formatClock(elapsed)}
              <span className="text-text-3">
                {" "}
                · {progress.completedSets}/{progress.totalSets}
                <span className="max-[359px]:hidden"> sets</span>
              </span>
            </p>
          </div>
          {rest ? (
            <RestChip timer={rest} nextText={restNext} expanded={restOpen} onToggle={() => setRestOpen((o) => !o)} onClose={() => setRest(null)} />
          ) : null}
          {/* Under 360 px with a rest running, Finish is a check so the exercise name keeps its room. */}
          <Button variant={allDone ? "ember" : "secondary"} size="sm" onClick={askFinish} className={cn(rest && "max-[359px]:px-2.5")}>
            {rest ? <Check aria-hidden className="hidden size-4 max-[359px]:block" /> : null}
            <span className={cn(rest && "max-[359px]:sr-only")}>Finish</span>
          </Button>
          <IconButton label="Workout options" icon={<Ellipsis />} onClick={() => setSheet("menu")} className="-mr-2" />
        </div>
        {rest && restOpen ? (
          <RestControls
            timer={rest}
            nextText={restNext}
            onAdjust={(d) => setRest(adjustRest(rest, d, Date.now()))}
            onSkip={() => {
              setRest(null);
              setRestOpen(false);
            }}
            onPreset={(s) => setRest(setRestLength(rest, s, Date.now()))}
          />
        ) : null}
        {list.length > 0 ? (
          <ExerciseRail
            items={list.map((e, i) => ({
              id: e.id,
              name: defOf(e.exerciseId)?.name ?? "Exercise",
              tag: labels.get(e.id) ?? String(i + 1),
              done: e.sets.filter((s) => s.completedAt).length,
              total: e.sets.length,
              skipped: !!e.skipped,
            }))}
            activeId={focused?.id ?? null}
            onSelect={(id) => {
              setRailOpen(false);
              focusExercise(id);
            }}
            onAdd={() => setSheet("add")}
            collapsed={!railOpen}
          />
        ) : null}
      </header>

      <div className="mx-auto max-w-[560px] pt-5">
        {fresh && (block || layoff) ? (
          <BlockNote status={block} layoff={layoff} isDeload={!!workout.isDeload} className="mb-5" />
        ) : null}
        {showReadiness ? (
          <ReadinessCard
            onAnswer={answerReadiness}
            onSkip={() => setReadinessSkipped(true)}
          />
        ) : null}
        {readinessUndo ? (
          <div role="status" className="mb-6 flex items-center gap-3 rounded-card bg-surface-2 px-4 py-3" data-testid="readiness-result">
            <p className="min-w-0 flex-1 text-15 text-text">
              Eased for today: <span className="font-mono">{readinessUndo.before}</span> → <span className="font-mono">{readinessUndo.after}</span> working sets, loads a touch lighter and an extra rep in reserve.
            </p>
            <Button
              variant="ghost"
              size="sm"
              className="-mr-2 shrink-0 text-text-2"
              onClick={() => {
                const exs = readinessUndo.exercises;
                commit((w) => ({ ...w, readiness: null, exercises: exs }));
                setReadinessUndo(null);
              }}
            >
              Undo
            </Button>
          </div>
        ) : null}
        {/* A question about the lift on screen sits by its next set; about another one, above the page. */}
        {question && rirExercise?.id !== focused?.id ? question : null}

        {/* One page per exercise: only the exercise being done (the rail above lists the rest). */}
        <div ref={pageRef} data-exercise-page className="touch-pan-y" {...pageGestures}>
        {focused && pair.length > 1 ? (
          <PairStrip list={list} block={pair} focusIndex={focusIndex} labels={labels} defOf={defOf} unit={unit} onSelect={focusExercise} />
        ) : null}
        {focused ? (
          <ExerciseCard
            key={focused.id}
            exercise={focused}
            def={focusedDef}
            unit={unit}
            supersetLabel={labels.get(focused.id)}
            supersetWith={pair.length > 1 ? [] : partners}
            restLine={restLine}
            ladder={ladderMove(programDay, focusIndex, focused.exerciseId, custom)}
            perSetRir={perSetRir}
            onSetRir={(id, r) => commit((w) => updateSet(w, focused.id, id, { rir: r }))}
            previous={previous}
            flags={flags}
            note={focusedDef ? exerciseNote(data, focusedDef.id) : null}
            selectedSetId={selectedSet?.id ?? null}
            hint={hints[focused.id] ?? null}
            question={rirExercise?.id === focused.id ? question : null}
            onSelectSet={(id) => setSelectedSetId(id)}
            onChangeSet={changeSet}
            onUncheck={(id) => {
              commit((w) => uncompleteSet(w, focused.id, id));
              setSelectedSetId(id);
            }}
            onRemoveSet={(id) => {
              commit((w) => removeSet(w, focused.id, id));
              setSelectedSetId(null);
            }}
            onAddSet={() => {
              const id = newId();
              let n = 0;
              commit((w) => addSet(w, focused.id, () => (n++ === 0 ? id : newId())));
              setSelectedSetId(id);
            }}
            onUndoHint={() => undoHint(focused.id)}
            onDismissHint={() => setHints((h) => ({ ...h, [focused.id]: null }))}
            onOpenInfo={() => setSheet("info")}
            onOpenHistory={() => setSheet("history")}
            onOpenActions={() => setSheet("actions")}
            onOpenPlates={(kg) => {
              setPlateKg(kg);
              setSheet("plates");
            }}
            onUnskip={() => commit((w) => setSkipped(w, focused.id, false))}
            onHoldDone={(id, sec) => {
              changeSet(id, { durationS: sec }, false);
              completeSelected();
            }}
          />
        ) : (
          <EmptyWorkout onAdd={() => setSheet("add")} />
        )}
        </div>

      </div>

      {/* Bottom dock: the one primary action (the rest timer lives in the top bar) */}
      {!keyboard && list.length > 0 ? (
        <div ref={dockRef} className="pointer-events-none fixed inset-x-0 bottom-0 z-30 bg-linear-to-t from-bg via-bg/85 to-transparent pt-8 pb-safe">
          <div data-dock className="pointer-events-auto mx-auto flex max-w-[600px] flex-col gap-2 px-gutter pb-3 [@media(max-height:700px)]:gap-1.5 [@media(max-height:700px)]:pb-2">
            <div className="rounded-[14px] bg-bg/80 backdrop-blur-xl">
              {allDone ? (
                <Button variant="ember" size="lg" block className="h-15 text-17 [@media(max-height:700px)]:h-13" leadingIcon={<Check />} onClick={askFinish}>
                  Finish workout
                </Button>
              ) : selectedSet && !focused?.skipped ? (
                <Button variant="ember" size="lg" block className="h-15 text-17 [@media(max-height:700px)]:h-13" leadingIcon={<Check />} onClick={completeSelected}>
                  {selectedLabel}
                </Button>
              ) : (
                <Button
                  variant="ember"
                  size="lg"
                  block
                  className="h-15 text-17 [@media(max-height:700px)]:h-13"
                  onClick={() => {
                    const i = firstOpenExercise(workout, focusIndex + 1);
                    if (i >= 0) focusExercise(list[i]!.id);
                  }}
                >
                  Next exercise
                </Button>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Sheets */}
      <WorkoutOverviewSheet
        open={sheet === "overview"}
        onOpenChange={(o) => setSheet(o ? "overview" : null)}
        workout={workout}
        labels={labels}
        defOf={defOf}
        custom={custom}
        unit={unit}
        elapsed={past ? fmtPastDay(workout.startedAt, clock) : formatClock(elapsed)}
        activeId={focused?.id ?? null}
        onSelect={(id) => {
          setSheet(null);
          focusExercise(id);
        }}
        onAdd={() => setSheet("add")}
        onFinish={() => {
          setSheet(null);
          askFinish();
        }}
      />
      <ActionSheet
        open={sheet === "menu"}
        onOpenChange={(o) => setSheet(o ? "menu" : null)}
        title="Workout"
        actions={[
          { label: "Workout overview", icon: <ListChecks />, description: "Every exercise, what's done and what's left", onSelect: () => setSheet("overview") },
          { label: "Add exercise", icon: <Plus />, onSelect: () => setSheet("add") },
          { label: "Reorder exercises", icon: <ListOrdered />, disabled: list.length < 2, onSelect: () => setSheet("reorder") },
          { label: "Workout notes", icon: <NotebookPen />, description: workout.notes ? workout.notes.slice(0, 60) : undefined, onSelect: () => setSheet("notes") },
          { label: "Rest timer and logging", icon: <Timer />, description: "Sound, per-set effort, readiness check", onSelect: () => setSheet("rest") },
          { label: "Discard workout", icon: <Trash2 />, destructive: true, onSelect: () => setConfirm("discard") },
        ]}
      />
      {focused && focusedDef ? (
        <>
          <ActionSheet
            open={sheet === "actions"}
            onOpenChange={(o) => setSheet(o ? "actions" : null)}
            title={focusedDef.name}
            actions={[
              { label: "Swap exercise", icon: <ArrowLeftRight />, description: "Same movement, favourites first", onSelect: () => setSheet("swap") },
              ...(isBarbellLoaded(focusedDef)
                ? [{ label: "Plate calculator", icon: <Weight />, onSelect: () => (setPlateKg(selectedSet?.massKg ?? focused.recommendedKg ?? 0), setSheet("plates")) }]
                : []),
              { label: "Exercise notes", icon: <NotebookPen />, description: "For this session", onSelect: () => setSheet("exerciseNotes") },
              { label: "Move up", icon: <ArrowUp />, disabled: focusIndex === 0, onSelect: () => commit((w) => moveExercise(w, focusIndex, focusIndex - 1)) },
              { label: "Move down", icon: <ArrowDown />, disabled: focusIndex === list.length - 1, onSelect: () => commit((w) => moveExercise(w, focusIndex, focusIndex + 1)) },
              focused.skipped
                ? { label: "Un-skip", icon: <SkipForward />, onSelect: () => commit((w) => setSkipped(w, focused.id, false)) }
                : {
                    label: "Skip today",
                    icon: <SkipForward />,
                    onSelect: () => {
                      commit((w) => setSkipped(w, focused.id, true));
                      const i = firstOpenExercise(latest.current, focusIndex + 1);
                      if (i >= 0) focusExercise(latest.current.exercises[i]!.id);
                    },
                  },
              { label: "Remove from workout", icon: <X />, destructive: true, onSelect: () => setConfirm("remove") },
            ]}
          />
          <PickExerciseSheet
            open={sheet === "swap"}
            onOpenChange={(o) => setSheet(o ? "swap" : null)}
            title="Swap exercise"
            description={focused.sets.some((s) => s.completedAt) ? `Sets logged for ${focusedDef.name} will be replaced.` : `Instead of ${focusedDef.name}`}
            exclude={inWorkout}
            suggestions={alternatives}
            suggestionsTitle="Same movement"
            pickLabel="Swap to"
            onPick={(d) => swapTo(d.id)}
          />
          <ExerciseInfoSheet open={sheet === "info"} onOpenChange={(o) => setSheet(o ? "info" : null)} def={focusedDef} unit={unit} excludeWorkoutId={workout.id} />
          <ExerciseHistorySheet open={sheet === "history"} onOpenChange={(o) => setSheet(o ? "history" : null)} def={focusedDef} unit={unit} excludeWorkoutId={workout.id} />
          <PlateSheet open={sheet === "plates"} onOpenChange={(o) => setSheet(o ? "plates" : null)} totalKg={plateKg} unit={unit} exerciseName={focusedDef.name} trapBar={focusedDef.equipment.includes("trap_bar")} />
          <NotesSheet
            open={sheet === "exerciseNotes"}
            onOpenChange={(o) => setSheet(o ? "exerciseNotes" : null)}
            title={`${focusedDef.name} notes`}
            initial={focused.notes ?? ""}
            onSave={(t) => commit((w) => setExerciseNotes(w, focused.id, t))}
          />
        </>
      ) : null}
      <PickExerciseSheet
        open={sheet === "add"}
        onOpenChange={(o) => setSheet(o ? "add" : null)}
        title="Add exercise"
        exclude={inWorkout}
        pickLabel="Add"
        onPick={(d) => addExercise(d.id)}
      />
      <ReorderSheet
        open={sheet === "reorder"}
        onOpenChange={(o) => setSheet(o ? "reorder" : null)}
        exercises={list}
        data={data}
        onMove={(from, to) => commit((w) => moveExercise(w, from, to))}
      />
      <NotesSheet
        open={sheet === "notes"}
        onOpenChange={(o) => setSheet(o ? "notes" : null)}
        title="Workout notes"
        initial={workout.notes ?? ""}
        onSave={(t) =>
          commit((w) => {
            const next = { ...w };
            if (t.trim()) next.notes = t;
            else delete next.notes;
            return next;
          })
        }
      />
      <RestSettingsSheet open={sheet === "rest"} onOpenChange={(o) => setSheet(o ? "rest" : null)} />

      <ConfirmDialog
        open={confirm === "finish"}
        onOpenChange={(o) => setConfirm(o ? "finish" : null)}
        title={progress.completedSets === 0 ? "End without saving?" : progress.pendingSets > 0 ? `Finish with ${progress.pendingSets} ${progress.pendingSets === 1 ? "set" : "sets"} unchecked?` : "Finish workout?"}
        description={
          progress.completedSets === 0
            ? "Nothing is checked off yet, so nothing will be saved and your plan stays on this session."
            : progress.pendingSets > 0
              ? "Unchecked sets aren't saved. Everything you checked off is."
              : "Nice work. Your summary is next."
        }
        confirmLabel={progress.completedSets === 0 ? "End session" : "Finish"}
        onConfirm={() => doFinish()}
        secondary={progress.completedSets > 0 ? { label: "Change date", onSelect: () => setDating(true) } : undefined}
      />
      <SessionDateSheet
        open={dating}
        onOpenChange={setDating}
        workout={workout}
        custom={custom}
        onFinish={(w) => doFinish(w)}
      />
      <ConfirmDialog
        open={confirm === "discard"}
        onOpenChange={(o) => setConfirm(o ? "discard" : null)}
        title="Discard this workout?"
        description="Every set logged in this session is deleted. This can't be undone."
        confirmLabel="Discard"
        destructive
        onConfirm={doDiscard}
      />
      <ConfirmDialog
        open={confirm === "remove"}
        onOpenChange={(o) => setConfirm(o ? "remove" : null)}
        title={`Remove ${focusedDef?.name ?? "this exercise"}?`}
        description={focused?.sets.some((s) => s.completedAt) ? "Its logged sets are removed from this session." : undefined}
        confirmLabel="Remove"
        destructive
        onConfirm={() => {
          if (!focused) return;
          const i = focusIndex;
          commit((w) => removeExercise(w, focused.id));
          const rest = latest.current.exercises;
          setFocusId(rest[Math.min(i, rest.length - 1)]?.id ?? null);
          setSelectedSetId(null);
        }}
      />
    </div>
  );
}

function ExerciseRail({
  items,
  activeId,
  onSelect,
  onAdd,
  collapsed,
}: {
  items: Array<{ id: Id; name: string; tag: string; done: number; total: number; skipped: boolean }>;
  activeId: Id | null;
  onSelect: (id: Id) => void;
  onAdd: () => void;
  /** Folded away on short screens (≤ 640 px tall) until the header's exercise name opens it. */
  collapsed: boolean;
}) {
  const activeRef = useRef<HTMLButtonElement>(null);
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    // Scroll only the rail, sideways: scrollIntoView would also touch the page's scroll and cancel
    // the logger's own reveal of the set being edited.
    const el = activeRef.current;
    const rail = navRef.current;
    if (!el || !rail) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    rail.scrollTo({ left: el.offsetLeft - (rail.clientWidth - el.offsetWidth) / 2, behavior: reduced ? "auto" : "smooth" });
  }, [activeId]);
  return (
    <nav ref={navRef} id="logger-rail" aria-label="Exercises" className={cn("-mx-gutter overflow-x-auto px-gutter pb-3 [scrollbar-width:none] lg:-mx-8 lg:px-8", collapsed && "[@media(max-height:640px)]:hidden")}>
      <ol className="flex w-max gap-2">
        {items.map((it) => {
          const active = it.id === activeId;
          const complete = it.total > 0 && it.done === it.total;
          return (
            <li key={it.id}>
              <button
                ref={active ? activeRef : undefined}
                type="button"
                onClick={() => onSelect(it.id)}
                aria-current={active ? "step" : undefined}
                aria-label={`${it.tag}. ${it.name}, ${it.skipped ? "skipped" : `${it.done} of ${it.total} sets`}`}
                className={cn(
                  "flex h-11 max-w-[176px] items-center gap-2 rounded-full border pr-3.5 pl-1.5 text-13 font-semibold transition-colors duration-150",
                  active ? "border-text bg-text text-bg" : "border-border bg-surface text-text-2 active:bg-surface-2",
                )}
              >
                <span
                  className={cn(
                    "flex h-8 min-w-8 items-center justify-center rounded-full px-1 font-mono text-11",
                    active ? "bg-bg/15 text-bg" : complete ? "bg-text text-bg" : "bg-surface-2 text-text-2",
                  )}
                >
                  {complete ? <Check aria-hidden className="size-3.5" strokeWidth={3} /> : it.tag}
                </span>
                <span className={cn("truncate", it.skipped && "line-through opacity-60")}>{it.name}</span>
              </button>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            onClick={onAdd}
            className="flex h-11 items-center gap-1.5 rounded-full border border-dashed border-border px-3.5 text-13 font-semibold text-text-2 active:bg-surface-2"
          >
            <Plus aria-hidden className="size-4" /> Add
          </button>
        </li>
      </ol>
    </nav>
  );
}

function EmptyWorkout({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex flex-col items-start gap-4 rounded-card border border-dashed border-border px-5 py-8">
      <h2 className="font-display display-tight text-30 text-text">An empty bar</h2>
      <p className="text-15 text-text-2">Add the exercises you want to do. Credo suggests a load for each from your history.</p>
      <Button variant="ember" size="lg" leadingIcon={<Plus />} onClick={onAdd}>
        Add exercise
      </Button>
    </div>
  );
}

/**
 * Keeps the set being edited fully visible between the sticky header and the bottom dock (rest
 * bar + primary action) at every viewport, with or without the on-screen keyboard: on a new
 * exercise or set, when the rest bar appears or the dock changes size, when a prompt above it
 * appears, and when focus moves into the set editor. Shows the exercise title too when it fits.
 * Returns the dock's measured height for the content's bottom padding.
 */
function useRevealActiveSet(dockRef: React.RefObject<HTMLDivElement | null>, deps: unknown[]): number {
  const [dockHeight, setDockHeight] = useState(0);
  const reveal = useCallback((smooth: boolean) => {
    const el = document.querySelector<HTMLElement>("[data-active-set]");
    const ask = document.querySelector("[data-ask]")?.getBoundingClientRect();
    if (!el && !ask) return;
    const vv = window.visualViewport;
    const headerBottom = document.querySelector("[data-logger-header]")?.getBoundingClientRect().bottom ?? 0;
    const dock = dockRef.current?.querySelector<HTMLElement>("[data-dock]");
    const viewBottom = dock ? dock.getBoundingClientRect().top : vv ? vv.offsetTop + vv.height : window.innerHeight;
    const top = headerBottom + 12;
    const bottom = viewBottom - 12;
    const scrollBy = (delta: number) => {
      if (Math.abs(delta) < 1) return;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: window.scrollY + delta, behavior: smooth && !reduced ? "smooth" : "auto" });
    };
    // An open question comes first, with as much of the set as fits; answering it reveals the set.
    if (ask) {
      const end = Math.max(ask.bottom, el?.getBoundingClientRect().bottom ?? 0);
      if (ask.top < top) scrollBy(ask.top - top);
      else if (end > bottom) scrollBy(Math.min(end - bottom, ask.top - top));
      return;
    }
    if (!el) return;
    const set = el.getBoundingClientRect();
    // The next set's row belongs in view too (what comes after this one), when both fit.
    const nextRow = el.closest("li")?.nextElementSibling?.getBoundingClientRect();
    const r = nextRow && nextRow.bottom - set.top <= bottom - top ? { top: set.top, bottom: nextRow.bottom } : set;
    const card = el.closest("[data-exercise-card]")?.getBoundingClientRect();
    let delta = 0;
    // Prefer the exercise title in view as well, when the title and the set both fit.
    if (card && r.bottom - card.top <= bottom - top) {
      if (card.top < top) delta = card.top - top;
      else if (r.bottom > bottom) delta = r.bottom - bottom;
    } else if (r.bottom > bottom) delta = Math.min(r.bottom - bottom, r.top - top);
    else if (r.top < top) delta = r.top - top;
    scrollBy(delta);
  }, [dockRef]);

  // After every change that moves the set or the dock (layout is final here, before paint) —
  // including the content's bottom padding growing with the dock, which may make room to scroll.
  useLayoutEffect(() => {
    reveal(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, dockHeight]);

  // The dock grows (rest bar), shrinks or hides (keyboard): re-measure and reveal again.
  useLayoutEffect(() => {
    const node = dockRef.current;
    if (!node) {
      setDockHeight(0);
      return;
    }
    const measure = () => {
      setDockHeight(node.getBoundingClientRect().height);
      reveal(true);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  // Focus into the set editor (typing a weight): once the keyboard has settled, keep it in view.
  useEffect(() => {
    let timer = 0;
    const onFocus = (e: FocusEvent) => {
      if (!(e.target instanceof HTMLElement) || !e.target.closest("[data-active-set]")) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => reveal(false), 320);
    };
    const vv = window.visualViewport;
    const onViewport = () => reveal(false);
    document.addEventListener("focusin", onFocus);
    vv?.addEventListener("resize", onViewport);
    window.addEventListener("orientationchange", onViewport);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("focusin", onFocus);
      vv?.removeEventListener("resize", onViewport);
      window.removeEventListener("orientationchange", onViewport);
    };
  }, [reveal]);

  return dockHeight;
}
