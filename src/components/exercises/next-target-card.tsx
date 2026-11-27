"use client";

import { useMemo } from "react";
import { getExercise, rirPhrase, type ExerciseDefinition, type MassUnit } from "@/domain";
import { useUserData } from "@/data/hooks";
import { useNow } from "@/lib/app-hooks";
import { cn } from "@/lib/cn";
import { ROLE_LABEL, loadAndReps, nextTargetFor, progressionLine, progressionName } from "@/lib/programming";

/**
 * How Credo progresses this exercise for this lifter, the next target (load, reps per set, effort)
 * with its one-line reason, and for bodyweight families the ladder with the current rung.
 */
export function NextTargetCard({ def, unit }: { def: ExerciseDefinition; unit: MassUnit }) {
  const { data } = useUserData();
  const now = useNow();
  const minute = Math.floor(now / 60_000) * 60_000;
  const t = useMemo(() => (minute === 0 ? null : nextTargetFor(data, def, minute)), [data, def, minute]);
  if (!t) return null;
  const { rec } = t;
  const mode = { name: progressionName(rec.mode), line: progressionLine(rec.mode) };
  const today = getExercise(rec.exerciseId, data.customExercises);
  const reps = rec.sets.map((s) => s.reps);
  const rir = rec.sets[0]?.rir;
  const ladder = def.ladder;
  return (
    <section aria-labelledby="next-target" className="rounded-card border border-border bg-surface p-4" data-testid="next-target">
      <h2 id="next-target" className="label-caps text-text-2">
        Your progression
      </h2>
      <p className="mt-2 text-15 font-semibold text-text">{mode.name}</p>
      <p className="text-13 text-text-2">
        {mode.line} {t.inPlan ? `As a ${ROLE_LABEL[t.role].toLowerCase()} in your plan.` : ""}
      </p>
      <div className="mt-3 rounded-control bg-surface-2 px-3 py-2.5">
        <p className="text-13 text-text-2">Next time{today && today.id !== def.id ? ` · ${today.name}` : ""}</p>
        <p className="font-mono text-17 text-text">{loadAndReps(rec.massKg, reps, unit, (today ?? def).tracking, (today ?? def).perSide)}</p>
        {rir != null ? <p className="text-13 text-text-2">{rirPhrase(rir)}</p> : null}
        <p className="mt-1 text-13 text-text-3">{rec.rationale}</p>
      </div>
      {ladder && ladder.length > 1 ? (
        <div className="mt-4">
          <p className="mb-2 text-13 text-text-2">The ladder, easier to harder</p>
          <ol aria-label="Progression ladder" className="flex flex-col gap-1">
            {ladder.map((id, i) => {
              const rung = getExercise(id, data.customExercises);
              const current = id === rec.exerciseId;
              return (
                <li
                  key={id}
                  aria-current={current ? "step" : undefined}
                  className={cn("flex min-h-9 items-center gap-3 rounded-control px-2.5", current ? "bg-text text-bg" : "text-text-2")}
                >
                  <span className="w-4 font-mono text-11">{i + 1}</span>
                  <span className={cn("text-13", current && "font-semibold")}>{rung?.name ?? id}</span>
                  {current ? <span className="ml-auto text-11">You are here</span> : id === def.id ? <span className="ml-auto text-11">This page</span> : null}
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}
    </section>
  );
}
