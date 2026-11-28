"use client";

import { useMemo } from "react";
import { briefRationale, getExercise, inActivePlan, nextPrescriptionFor, rirPhrase, type ExerciseDefinition, type MassUnit } from "@/domain";
import { useUserData } from "@/data/hooks";
import { useNow } from "@/lib/app-hooks";
import { cn } from "@/lib/cn";
import { ROLE_LABEL, prescriptionLine, progressionLine, progressionName } from "@/lib/programming";
import { Disclosure } from "@/components/ui/disclosure";

/**
 * The next prescription (`nextPrescriptionFor`: what the next session that has this lift will
 * prescribe, or what adding it by hand gives) as the hub states it, with its effort and one-line
 * reason; how Credo progresses the exercise, the full reasoning and (bodyweight families) the
 * ladder open on tap.
 */
export function NextTargetCard({ def, unit }: { def: ExerciseDefinition; unit: MassUnit }) {
  const { data } = useUserData();
  const now = useNow();
  // As of now (useNow ticks each minute), never a rounded-down minute: a session finished
  // moments ago must already count, as it does on the summary and Today.
  const next = useMemo(() => (now === 0 ? null : nextPrescriptionFor(data, def.id, now)), [data, def.id, now]);
  if (!next) return null;
  const today = getExercise(next.exerciseId, data.customExercises) ?? def;
  const inPlan = inActivePlan(data, def.id);
  const working = next.sets.filter((s) => s.kind === "working");
  const rir = working[0]?.targetRir;
  const mode = next.progression ? { name: progressionName(next.progression), line: progressionLine(next.progression) } : null;
  const ladder = def.ladder;
  const brief = briefRationale(next);
  const role = next.role ?? null;
  return (
    <section aria-labelledby="next-target" className="rounded-card border border-border bg-surface" data-testid="next-target">
      <div className="px-4 pt-3 pb-3">
        <h2 id="next-target" className="label-caps text-text-2">
          Next time{today.id !== def.id ? ` · ${today.name}` : ""}
        </h2>
        <p className="mt-1 font-mono text-17 text-text" data-testid="next-target-line">
          {prescriptionLine(next, unit, today)}
          {rir != null ? <span className="font-sans text-13 text-text-2"> · {rirPhrase(rir)}</span> : null}
        </p>
        {brief ? <p className="mt-0.5 text-13 text-text-2">{brief}</p> : null}
      </div>
      {mode || next.rationale || (ladder && ladder.length > 1) ? (
        <Disclosure title={mode?.name ?? "Why"} className="border-t border-border" contentClassName="flex flex-col gap-2 text-13 text-text-2">
          {mode ? (
            <p>
              {mode.line} {inPlan && role ? `As a ${ROLE_LABEL[role].toLowerCase()} in your plan.` : ""}
            </p>
          ) : null}
          {next.rationale ? <p className="text-text-3">{next.rationale}</p> : null}
          {ladder && ladder.length > 1 ? (
            <div className="mt-1">
              <p className="mb-2">The ladder, easier to harder</p>
              <ol aria-label="Progression ladder" className="flex flex-col gap-1">
                {ladder.map((id, i) => {
                  const rung = getExercise(id, data.customExercises);
                  const current = id === today.id;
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
        </Disclosure>
      ) : null}
    </section>
  );
}
