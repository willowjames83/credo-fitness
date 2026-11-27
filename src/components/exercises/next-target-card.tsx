"use client";

import { useMemo } from "react";
import { ChevronDown } from "lucide-react";
import { getExercise, rirPhrase, type ExerciseDefinition, type MassUnit, nextTargetFor } from "@/domain";
import { useUserData } from "@/data/hooks";
import { useNow } from "@/lib/app-hooks";
import { cn } from "@/lib/cn";
import { ROLE_LABEL, loadAndReps, progressionLine, progressionName } from "@/lib/programming";

/**
 * The next target (load, reps per set, effort) with its one-line reason; how Credo progresses the
 * exercise, the full reasoning and (bodyweight families) the ladder open on tap.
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
  const brief = rec.brief;
  return (
    <section aria-labelledby="next-target" className="rounded-card border border-border bg-surface" data-testid="next-target">
      <div className="px-4 pt-3 pb-3">
        <h2 id="next-target" className="label-caps text-text-2">
          Next time{today && today.id !== def.id ? ` · ${today.name}` : ""}
        </h2>
        <p className="mt-1 font-mono text-17 text-text">
          {loadAndReps(rec.massKg, reps, unit, (today ?? def).tracking, (today ?? def).perSide)}
          {rir != null ? <span className="font-sans text-13 text-text-2"> · {rirPhrase(rir)}</span> : null}
        </p>
        <p className="mt-0.5 text-13 text-text-2">{brief}</p>
      </div>
      <details className="group border-t border-border">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 text-13 font-medium text-text-2 [&::-webkit-details-marker]:hidden">
          <span className="flex-1">{mode.name}</span>
          <ChevronDown aria-hidden className="size-4 text-text-3 transition-transform group-open:rotate-180" />
        </summary>
        <div className="flex flex-col gap-2 px-4 pb-4 text-13 text-text-2">
          <p>
            {mode.line} {t.inPlan ? `As a ${ROLE_LABEL[t.role].toLowerCase()} in your plan.` : ""}
          </p>
          <p className="text-text-3">{rec.rationale}</p>
          {ladder && ladder.length > 1 ? (
            <div className="mt-1">
              <p className="mb-2">The ladder, easier to harder</p>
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
        </div>
      </details>
    </section>
  );
}
