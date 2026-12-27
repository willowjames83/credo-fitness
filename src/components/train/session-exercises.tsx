"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Heart } from "lucide-react";
import { ExerciseThumb } from "@/components/exercises/movement-photo";
import { briefRationale, favoriteIds, getExercise, type UserData, type Workout } from "@/domain";
import { supersetLabels } from "@/domain/engine/logging";
import { useUnits } from "@/lib/app-hooks";
import { cn } from "@/lib/cn";
import { prescriptionEffort, prescriptionLine } from "@/lib/programming";
import { exerciseHref } from "@/lib/session-plan";

/**
 * Every exercise of a planned session with its prescription. The picture opens the exercise (its
 * photo and demo; Back returns to `from`), the row opens why it is there.
 */
export function SessionExercises({ workout, data, from, className }: { workout: Workout; data: UserData; from: string; className?: string }) {
  const { mass: unit } = useUnits();
  const [openId, setOpenId] = useState<string | null>(null);
  const favs = useMemo(() => new Set(favoriteIds(data)), [data]);
  const labels = supersetLabels(workout.exercises);
  return (
    <ol className={cn("overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border", className)}>
      {workout.exercises.map((e, i) => {
        const def = getExercise(e.exerciseId, data.customExercises);
        const effort = prescriptionEffort(e);
        const tag = labels.get(e.id);
        const joined = !!tag && i > 0 && workout.exercises[i - 1]!.supersetGroup === e.supersetGroup;
        const name = def?.name ?? e.exerciseId;
        const open = openId === e.id;
        const brief = briefRationale(e);
        return (
          <li key={e.id} className={cn(joined && "!border-t-0")}>
            <div className="flex items-stretch">
              <Link
                href={exerciseHref(e.exerciseId, from)}
                aria-label={`Open ${name}`}
                className={cn("shrink-0 py-2 pl-3 transition-opacity active:opacity-70", joined && "pt-0")}
              >
                <ExerciseThumb exercise={def} />
              </Link>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenId(open ? null : e.id)}
                className={cn("flex min-w-0 flex-1 flex-col justify-center py-2 pr-3 pl-3 text-left active:bg-surface-2", joined && "pt-0")}
              >
                <span className="flex w-full min-w-0 items-center gap-1.5 text-15 font-medium text-text">
                  {tag ? <span className="shrink-0 font-mono text-13 font-normal text-text-2">{tag}</span> : null}
                  <span className="truncate">{name}</span>
                  {favs.has(e.exerciseId) ? (
                    <Heart aria-label="Favourite" className="size-3.5 shrink-0 fill-ember text-ember" strokeWidth={0} />
                  ) : null}
                </span>
                <span className="mt-0.5 block font-mono text-13 text-text-2" data-testid="prescription">
                  {prescriptionLine(e, unit, def)}
                </span>
              </button>
            </div>
            {open ? (
              <div className="pr-4 pb-3 pl-18 text-13 text-text-2" data-testid="exercise-reason">
                {brief ? <p className="font-medium text-text">{brief}</p> : null}
                {e.rationale && e.rationale !== brief ? <p className="mt-1">{e.rationale}</p> : null}
                {effort ? <p className="mt-1">Effort: {effort}</p> : null}
                {!brief && !e.rationale && !effort ? <p>As planned.</p> : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
