"use client";

import { Heart } from "lucide-react";
import { estimateDurationMin, FAVORITE_RATIONALE, getExercise, type CustomExercise, type Id, type Program } from "@/domain";
import { supersetLabels } from "@/domain/engine/logging";
import { muscleLabel } from "@/components/exercises/labels";
import { restText, targetText } from "@/components/workout/format";

/** Read-only view of a program's days: exercises, sets × reps, rest, supersets, rationale. */
export function ProgramDays({
  program,
  custom,
  favorites,
  highlightDayIndex,
}: {
  program: Pick<Program, "days">;
  custom: CustomExercise[];
  favorites: ReadonlySet<Id>;
  highlightDayIndex?: number | null;
}) {
  return (
    <ol className="flex flex-col gap-4">
      {program.days.map((day, di) => {
        const labels = supersetLabels(day.exercises.map((e, i) => ({ id: String(i), supersetGroup: e.supersetGroup })));
        return (
          <li key={day.id} className="overflow-hidden rounded-card border border-border bg-surface">
            <div className="flex items-baseline justify-between gap-3 border-b border-border px-4 py-3">
              <div className="min-w-0">
                <p className="label-caps text-text-3">
                  Day {di + 1}
                  {highlightDayIndex === di ? <span className="text-ember-ink"> · Next</span> : null}
                </p>
                <h3 className="mt-0.5 text-17 font-semibold text-text">{day.label}</h3>
                {day.focus.length > 0 ? <p className="truncate text-13 text-text-2">{day.focus.map(muscleLabel).join(" · ")}</p> : null}
              </div>
              <span className="shrink-0 font-mono text-13 text-text-2">~{estimateDurationMin(day.exercises, custom)} min</span>
            </div>
            <ul className="[&>*+*]:border-t [&>*+*]:border-border">
              {day.exercises.map((e, i) => {
                const def = getExercise(e.exerciseId, custom);
                const fav = favorites.has(e.exerciseId);
                const why = e.rationale ?? null;
                return (
                  <li key={i} className="flex gap-3 px-4 py-3">
                    <span className="w-6 shrink-0 pt-px font-mono text-13 text-text-3">{labels.get(String(i)) ?? i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="flex min-w-0 items-center gap-1.5 text-15 font-medium text-text">
                          <span className="truncate">{def?.name ?? e.exerciseId}</span>
                          {fav ? <Heart aria-label="Favourite" className="size-3.5 shrink-0 fill-ember text-ember" strokeWidth={0} /> : null}
                        </p>
                        <span className="shrink-0 font-mono text-13 text-text">
                          {targetText({ sets: e.sets, repMin: e.repMin, repMax: e.repMax, restS: e.restS }, def?.tracking)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-13 text-text-2">
                        Rest <span className="font-mono">{restText(e.restS)}</span>
                        {e.optional ? " · optional" : ""}
                      </p>
                      {why ? <p className={why.startsWith(FAVORITE_RATIONALE) ? "mt-0.5 text-13 text-ember-ink" : "mt-0.5 text-13 text-text-2"}>{why}</p> : null}
                      {e.notes ? <p className="mt-0.5 text-13 text-text-3">{e.notes}</p> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}
