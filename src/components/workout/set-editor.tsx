"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Pause, Play, Plus, Weight } from "lucide-react";
import { Stepper } from "@/components/ui/stepper";
import { Button } from "@/components/ui/button";
import {
  displayIncrement,
  displayMassValue,
  fromDisplayMass,
  type ExerciseDefinition,
  type MassUnit,
  type WorkoutExercise,
  type WorkoutSet,
} from "@/domain";
import type { SetPatch } from "@/domain/engine/logging";
import { formatClock } from "@/domain/engine/rest-timer";
import { cn } from "@/lib/cn";
import { playRestTone, primeAudio, vibrate } from "./feedback";
import { loadUnitLabel } from "./format";

const SHORT = "(max-height: 700px)";
/** True on short screens (an iPhone SE, a phone in landscape): the editor uses compact steppers. */
function useShortViewport(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(SHORT);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(SHORT).matches,
    () => false,
  );
}

/**
 * Inputs for one set, by tracking mode: weight × reps, bodyweight reps (+ optional added
 * load), a timed hold (with a built-in timer) or a distance (a carry with its load, a run without). Values
 * show in the user's unit; storage stays in kg.
 */
export function SetEditor({
  set,
  exercise,
  def,
  unit,
  onChange,
  onRemove,
  onPlates,
  onHoldDone,
}: {
  onRemove: () => void;
  onPlates?: () => void;
  /** Stopping the hold timer: log the time held and check the set off. */
  onHoldDone?: (seconds: number) => void;
  set: WorkoutSet;
  exercise: WorkoutExercise;
  def: ExerciseDefinition | undefined;
  unit: MassUnit;
  /** `cascade`: carry the value forward to later unchecked sets. */
  onChange: (patch: SetPatch, cascade: boolean) => void;
}) {
  const tracking = def?.tracking ?? "weight_reps";
  const short = useShortViewport();
  const size = short ? "md" : "lg";
  const gap = short ? "gap-2.5" : "gap-4";
  const step = def ? displayIncrement(def, unit) : unit === "lb" ? 5 : 2.5;
  const cascade = !set.completedAt;
  const loadValue = displayMassValue(set.massKg, unit);
  const setLoad = (v: number) => onChange({ massKg: fromDisplayMass(v, unit) }, cascade);
  const [showAdded, setShowAdded] = useState(set.massKg > 0);
  const addLoadButton =
    (tracking === "bodyweight_reps" || tracking === "duration") && !(set.massKg > 0 || showAdded) ? (
      <Button variant="ghost" size="sm" leadingIcon={<Plus />} onClick={() => setShowAdded(true)} className="-ml-2">
        Add load
      </Button>
    ) : null;
  const footer = (
    <div className="-mb-1 flex min-h-9 items-center justify-between">
      {addLoadButton ??
        (onPlates ? (
          <Button variant="ghost" size="sm" leadingIcon={<Weight />} onClick={onPlates} className="-ml-2">
            Plates
          </Button>
        ) : (
          <span />
        ))}
      <Button variant="ghost" size="sm" onClick={onRemove} className="-mr-2 text-text-2">
        Remove set
      </Button>
    </div>
  );

  const load = (label: string) => (
    <Stepper
      label={label}
      value={loadValue}
      onValueChange={setLoad}
      step={step}
      min={0}
      max={unit === "lb" ? 2000 : 900}
      unit={loadUnitLabel(unit, def?.perSide)}
      size={size}
    />
  );

  if (tracking === "duration") {
    return (
      <div className={cn("flex flex-col", gap)}>
        <Stepper
          label="Time"
          value={set.durationS ?? exercise.target.repMin}
          onValueChange={(v) => onChange({ durationS: Math.round(v) }, cascade)}
          step={5}
          min={0}
          max={3600}
          unit="s"
          integer
          size={size}
        />
        <HoldTimer
          key={set.id}
          targetS={set.durationS ?? exercise.target.repMin}
          onStop={(s) => (onHoldDone ? onHoldDone(s) : onChange({ durationS: s }, false))}
        />
        {set.massKg > 0 || showAdded ? load("Added load") : null}
        {footer}
      </div>
    );
  }

  if (tracking === "carry") {
    return (
      <div className={cn("flex flex-col", gap)}>
        {def?.incrementKg === 0 && set.massKg === 0 ? null : load(def?.perSide ? "Load per hand" : "Load")}
        <Stepper
          label="Distance"
          value={set.distanceM ?? exercise.target.repMin}
          onValueChange={(v) => onChange({ distanceM: Math.round(v) }, cascade)}
          step={def?.pattern === "cardio" ? 50 : 5}
          min={0}
          max={def?.pattern === "cardio" ? 20_000 : 2000}
          unit="m"
          integer
          size={size}
        />
        {footer}
      </div>
    );
  }

  const reps = (
    <Stepper
      label="Reps"
      value={set.reps ?? exercise.target.repMin}
      onValueChange={(v) => onChange({ reps: Math.round(v) }, cascade)}
      step={1}
      min={0}
      max={200}
      integer
      size={size}
    />
  );

  if (tracking === "bodyweight_reps") {
    return (
      <div className={cn("flex flex-col", gap)}>
        {reps}
        {set.massKg > 0 || showAdded ? load(def?.perSide ? "Added load per hand" : "Added load") : null}
        {footer}
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col", gap)}>
      {load(def?.perSide ? "Weight per hand" : "Weight")}
      {reps}
      {footer}
    </div>
  );
}

/**
 * Stopwatch for timed holds with a target cue: it counts up, buzzes at the target, and Stop
 * records the time held. Computed from a start timestamp so it survives backgrounding.
 */
function HoldTimer({ targetS, onStop }: { targetS: number; onStop: (seconds: number) => void }) {
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const cued = useRef(false);

  useEffect(() => {
    if (startedAt === null) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [startedAt]);

  const elapsed = startedAt === null ? 0 : Math.max(0, Math.floor((now - startedAt) / 1000));
  useEffect(() => {
    if (startedAt !== null && !cued.current && elapsed >= targetS && targetS > 0) {
      cued.current = true;
      vibrate([160, 80, 160]);
      playRestTone();
    }
  }, [elapsed, startedAt, targetS]);

  const running = startedAt !== null;
  const reached = running && elapsed >= targetS;
  return (
    <div className="flex items-center gap-3 rounded-control bg-surface-2 p-2 pl-4">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className={cn("font-mono text-30 leading-none font-medium tracking-tight", reached ? "text-success-ink" : "text-text")}>
          {formatClock(running ? elapsed : targetS)}
        </span>
        <span className="mt-1 text-13 text-text-2">
          {running ? (reached ? "Target reached — stop when done" : `Target ${formatClock(targetS)}`) : "Hold timer"}
        </span>
      </div>
      {running ? (
        <Button
          variant="primary"
          size="lg"
          leadingIcon={<Pause />}
          onClick={() => {
            onStop(elapsed);
            setStartedAt(null);
            cued.current = false;
          }}
        >
          Stop &amp; log
        </Button>
      ) : (
        <Button
          variant="secondary"
          size="lg"
          leadingIcon={<Play />}
          onClick={() => {
            primeAudio();
            cued.current = false;
            const t = Date.now();
            setNow(t);
            setStartedAt(t);
          }}
        >
          Start
        </Button>
      )}
    </div>
  );
}
