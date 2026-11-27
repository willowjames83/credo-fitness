"use client";

import { Heart } from "lucide-react";
import {
  SUPERSET_PARTNER_REST_S,
  estimateSessionMinutes,
  FAVORITE_RATIONALE,
  getExercise,
  inferRole,
  progressionModeFor,
  rirPhrase,
  targetRirForSet,
  type CustomExercise,
  type ExperienceLevel,
  type Id,
  type Program,
  type ProgramDay,
  type TrainingEmphasis,
} from "@/domain";
import { supersetLabels } from "@/domain/engine/logging";
import { muscleLabel } from "@/components/exercises/labels";
import { restText } from "@/components/workout/format";
import { cn } from "@/lib/cn";
import { PROGRESSION_LABEL, ROLE_LABEL, rangeText } from "@/lib/programming";

/**
 * Read-only view of a program's days: each day with its estimated minutes (against the requested
 * length when given), exercises with sets × reps, target effort, role and progression in plain
 * words, superset letters with their rests, and why the engine chose each one.
 */
export function ProgramDays({
  program,
  custom,
  favorites,
  highlightDayIndex,
  sessionMinutes,
  lifter,
  age,
}: {
  program: Pick<Program, "days">;
  custom: CustomExercise[];
  favorites: ReadonlySet<Id>;
  highlightDayIndex?: number | null;
  /** The requested session length, to show each day's minutes against it. */
  sessionMinutes?: number | null;
  /** Experience and emphasis, to name the progression of exercises the plan leaves unset. */
  lifter?: { experience: ExperienceLevel; emphasis: TrainingEmphasis };
  age?: number;
}) {
  return (
    <ol className="flex flex-col gap-4">
      {program.days.map((day, di) => (
        <DayCard key={day.id} day={day} index={di} custom={custom} favorites={favorites} highlight={highlightDayIndex === di} sessionMinutes={sessionMinutes} lifter={lifter} age={age} />
      ))}
    </ol>
  );
}

function DayCard({
  day,
  index,
  custom,
  favorites,
  highlight,
  sessionMinutes,
  lifter,
  age,
}: {
  day: ProgramDay;
  index: number;
  custom: CustomExercise[];
  favorites: ReadonlySet<Id>;
  highlight: boolean;
  sessionMinutes?: number | null;
  lifter?: { experience: ExperienceLevel; emphasis: TrainingEmphasis };
  age?: number;
}) {
  const labels = supersetLabels(day.exercises.map((e, i) => ({ id: String(i), supersetGroup: e.supersetGroup })));
  const minutes = estimateSessionMinutes(day, { custom, age });
  const over = sessionMinutes ? minutes > sessionMinutes * 1.1 : false;
  return (
    <li className="overflow-hidden rounded-card border border-border bg-surface" data-testid="program-day">
      <div className="flex items-baseline justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <p className="label-caps text-text-3">
            Day {index + 1}
            {highlight ? <span className="text-ember-ink"> · Next</span> : null}
          </p>
          <h3 className="mt-0.5 text-17 font-semibold text-text">{day.label}</h3>
          {day.focus.length > 0 ? <p className="truncate text-13 text-text-2">{day.focus.map(muscleLabel).join(" · ")}</p> : null}
        </div>
        <span className={cn("shrink-0 font-mono text-13", over ? "text-warning-ink" : "text-text-2")} aria-label={`About ${minutes} minutes${sessionMinutes ? ` of ${sessionMinutes}` : ""}`}>
          ~{minutes}
          {sessionMinutes ? <span className="text-text-3">/{sessionMinutes}</span> : null} min
        </span>
      </div>
      <ul>
        {day.exercises.map((e, i) => {
          const def = getExercise(e.exerciseId, custom);
          const fav = favorites.has(e.exerciseId);
          const why = e.rationale ?? null;
          const role = e.role ?? inferRole(day.exercises, i, custom);
          const mode = e.progression ?? (def && lifter ? progressionModeFor(def, role, lifter.experience, lifter.emphasis) : null);
          const rir = e.targetRir ?? targetRirForSet(0, e.sets, { role, def, experience: lifter?.experience });
          const tag = labels.get(String(i));
          const g = e.supersetGroup;
          const prevSame = !!tag && i > 0 && day.exercises[i - 1]!.supersetGroup === g;
          const nextSame = !!tag && i < day.exercises.length - 1 && day.exercises[i + 1]!.supersetGroup === g;
          const unit = def?.tracking === "duration" ? " s" : def?.tracking === "carry" ? " m" : "";
          const rest = tag
            ? nextSame
              ? `then ${restText(SUPERSET_PARTNER_REST_S)} to the partner`
              : `then rest ${restText(e.restS)} after the round`
            : `rest ${restText(e.restS)}`;
          return (
            <li key={i} className={cn("relative flex gap-3 px-4 py-3", i > 0 && !prevSame && "border-t border-border")} data-superset={tag ?? undefined}>
              {tag ? (
                <span
                  aria-hidden
                  className={cn("absolute left-[22px] w-px bg-border-strong", prevSame ? "top-0" : "top-[34px]", nextSame ? "bottom-0" : "h-0")}
                />
              ) : null}
              <span className={cn("relative w-6 shrink-0 pt-px font-mono text-13", tag ? "text-text" : "text-text-3")}>
                <span className={cn(tag && "rounded-[4px] bg-surface px-0.5")}>{tag ?? i + 1}</span>
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="flex min-w-0 items-center gap-1.5 text-15 font-medium text-text">
                    <span className="truncate">{def?.name ?? e.exerciseId}</span>
                    {fav ? <Heart aria-label="Favourite" className="size-3.5 shrink-0 fill-ember text-ember" strokeWidth={0} /> : null}
                  </p>
                  <span className="shrink-0 font-mono text-13 text-text">
                    {e.sets} × {rangeText(e.repMin, e.repMax)}
                    {unit}
                  </span>
                </div>
                <p className="mt-0.5 text-13 text-text-2">
                  {ROLE_LABEL[role]}
                  {mode ? ` · ${PROGRESSION_LABEL[mode].name.toLowerCase()}` : ""} · <span className="whitespace-nowrap">{rirPhrase(rir)}</span> ·{" "}
                  <span className="whitespace-nowrap">{rest}</span>
                  {e.optional ? " · optional" : ""}
                </p>
                {why ? <p className={why.startsWith(FAVORITE_RATIONALE) ? "mt-0.5 text-13 text-ember-ink" : "mt-0.5 text-13 text-text-3"}>{why}</p> : null}
                {e.notes ? <p className="mt-0.5 text-13 text-text-3">{e.notes}</p> : null}
              </div>
            </li>
          );
        })}
      </ul>
    </li>
  );
}
