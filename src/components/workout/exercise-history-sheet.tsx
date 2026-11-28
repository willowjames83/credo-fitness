"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { ExerciseHistory } from "@/components/exercises/exercise-history";
import { useUserData } from "@/data/hooks";
import { useNow } from "@/lib/app-hooks";
import { liftTrend, personalRecords, type ExerciseDefinition, type MassUnit } from "@/domain";

/**
 * An exercise's full history without leaving the workout: the same view as the top of its page
 * (the trend, best sets by rep count, last sessions with every set, records). The session in
 * progress is left out; it joins the history when it is finished.
 */
export function ExerciseHistorySheet({
  open,
  onOpenChange,
  def,
  unit,
  excludeWorkoutId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  def: ExerciseDefinition;
  unit: MassUnit;
  excludeWorkoutId: string;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={def.name} description="Your history">
      {open ? <HistoryBody def={def} unit={unit} excludeWorkoutId={excludeWorkoutId} /> : null}
    </Sheet>
  );
}

function HistoryBody({ def, unit, excludeWorkoutId }: { def: ExerciseDefinition; unit: MassUnit; excludeWorkoutId: string }) {
  const { data } = useUserData();
  const now = useNow();
  const workouts = useMemo(() => data.workouts.filter((w) => w.id !== excludeWorkoutId), [data.workouts, excludeWorkoutId]);
  const trend = useMemo(() => liftTrend(workouts, def.id, { custom: data.customExercises }), [workouts, data.customExercises, def.id]);
  const records = useMemo(
    () =>
      personalRecords(
        workouts.filter((w) => w.status === "completed"),
        { benchmarks: data.benchmarkResults, custom: data.customExercises },
      )
        .filter((p) => p.exerciseId === def.id)
        .reverse(),
    [workouts, data.benchmarkResults, data.customExercises, def.id],
  );
  if (trend.sessions.length === 0) {
    return (
      <p className="py-6 text-15 text-text-2" data-testid="exercise-history-empty">
        The first time you log {def.name}. Finish this session and its history starts here.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4 pb-2" data-testid="exercise-history-sheet">
      <ExerciseHistory def={def} trend={trend} records={records} unit={unit} now={now} />
      <Link
        href={`/app/train/exercises/${def.id}`}
        className="-mx-2 flex min-h-11 items-center gap-2 rounded-control px-2 text-15 font-medium text-text-2 transition-colors hover:text-text"
      >
        <span className="flex-1">Everything about {def.name}</span>
        <ChevronRight aria-hidden className="size-4 text-text-3" />
      </Link>
    </div>
  );
}
