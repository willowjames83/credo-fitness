"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { ShareButton } from "@/components/share";
import { Stat } from "@/components/ui/stat";
import {
  computeScores,
  getExercise,
  nextSession,
  prsForWorkout,
  setE1rm,
  workoutVolumeKg,
  type MassUnit,
  type TrackingMode,
  type UserData,
  type Workout,
  type WorkoutSet,
} from "@/domain";
import { cn } from "@/lib/cn";
import { SessionVolumeCard } from "@/components/volume/session-volume";
import { e1rmNumber, massNumber, setText, volumeText } from "./format";

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  month: "long",
  day: "numeric",
});

export interface WorkoutSummaryProps {
  /** A completed workout. */
  workout: Workout;
  /** The user's data (the workout is merged in if the snapshot predates it). */
  data: UserData;
  unit: MassUnit;
  /** The just-finished moment: show the "what's next" block and animate the records. */
  celebrate?: boolean;
  /** Footer actions (e.g. Done). */
  actions?: ReactNode;
  className?: string;
}

/**
 * A finished session: duration, volume, sets, each exercise's best set and e1RM, new records,
 * the change in Strength and Credo score, and what's next. Reused by the history detail page.
 */
export function WorkoutSummary({
  workout,
  data,
  unit,
  celebrate = false,
  actions,
  className,
}: WorkoutSummaryProps) {
  const reduced = useReducedMotion();
  const merged = useMemo<UserData>(() => {
    const others = data.workouts.filter((w) => w.id !== workout.id);
    return { ...data, workouts: [...others, workout] };
  }, [data, workout]);

  const s = useMemo(() => {
    const end = workout.endedAt ?? workout.startedAt;
    const custom = data.customExercises;
    const exercises = workout.exercises
      .map((e) => {
        const def = getExercise(e.exerciseId, custom);
        const sets = e.sets.filter((x) => x.kind === "working" && x.completedAt);
        if (sets.length === 0) return null;
        let best = sets[0]!;
        let bestE = setE1rm(best);
        for (const x of sets) {
          const v = setE1rm(x);
          const better =
            v > bestE ||
            (v === bestE &&
              ((x.reps ?? 0) > (best.reps ?? 0) ||
                (x.durationS ?? 0) > (best.durationS ?? 0) ||
                (x.distanceM ?? 0) > (best.distanceM ?? 0)));
          if (better) {
            best = x;
            bestE = v;
          }
        }
        return {
          id: e.id,
          exerciseId: e.exerciseId,
          name: def?.name ?? e.exerciseId,
          tracking: def?.tracking,
          sets: sets.length,
          best,
          e1rm: bestE,
          perSide: def?.perSide,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    const before = computeScores(merged, workout.startedAt - 1);
    const after = computeScores(merged, end + 1);
    return {
      durationS: Math.max(0, (end - workout.startedAt) / 1000),
      volumeKg: workoutVolumeKg(workout, custom),
      sets: exercises.reduce((a, e) => a + e.sets, 0),
      exercises,
      prs: prsForWorkout(merged.workouts, workout.id, data.benchmarkResults, data.customExercises),
      strength: { before: before.pillars.strength.score, after: after.pillars.strength.score },
      credo: { before: before.credo, after: after.credo },
      next: celebrate ? nextSession(data, end) : null,
    };
  }, [workout, data, merged, celebrate]);

  const prIds = new Set(s.prs.map((p) => p.exerciseId));

  return (
    <div className={cn("flex flex-col gap-8", className)}>
      <header>
        <p className="label-caps text-text-2">{dateFmt.format(workout.startedAt)}</p>
        <h1 className="mt-2 font-display display-tight text-44 text-text text-balance">
          {celebrate ? "Session done" : workout.name}
        </h1>
        {celebrate ? <p className="mt-1 text-17 text-text-2">{workout.name}</p> : null}
      </header>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-6 rounded-card border border-border bg-surface p-5 sm:grid-cols-4">
        <Stat
          label="Duration"
          value={
            s.durationS < 3600
              ? Math.round(s.durationS / 60)
              : `${Math.floor(s.durationS / 3600)}:${String(Math.round((s.durationS % 3600) / 60)).padStart(2, "0")}`
          }
          unit={s.durationS < 3600 ? "min" : "h"}
        />
        <Stat
          label="Volume"
          value={volumeText(s.volumeKg, unit).replace(` ${unit}`, "")}
          unit={unit}
        />
        <Stat label="Sets" value={s.sets} />
        <Stat label="Exercises" value={s.exercises.length} />
      </dl>

      {s.prs.length > 0 ? (
        <section aria-label="New records">
          <h2 className="mb-3 label-caps text-ember-ink">
            {s.prs.length === 1 ? "A new record" : `${s.prs.length} new records`}
          </h2>
          <ul className="overflow-hidden rounded-card border border-ember/40 bg-ember-tint [&>*+*]:border-t [&>*+*]:border-ember/20">
            {s.prs.map((pr, i) => {
              const name = getExercise(pr.exerciseId, data.customExercises)?.name ?? pr.exerciseId;
              const gain = pr.previousE1rmKg != null ? pr.e1rmKg - pr.previousE1rmKg : null;
              const reps = pr.kind === "reps";
              return (
                <motion.li
                  key={pr.exerciseId}
                  initial={celebrate && !reduced ? { opacity: 0, y: 8 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.15 + i * 0.06, duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                  className="flex items-center gap-2 py-2.5 pr-1.5 pl-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate text-15 font-semibold text-text">{name}</span>
                      <span className="shrink-0 font-mono text-15 text-text">
                        {massNumber(pr.set.massKg, unit)} × {pr.set.reps}
                      </span>
                    </div>
                    <p className="font-mono text-13 text-text-2">
                      {reps ? (
                        <>
                          Rep record{pr.previousReps != null ? <span className="text-ember-ink"> · was {pr.previousReps}</span> : null}
                        </>
                      ) : (
                        <>
                          e1RM {e1rmNumber(pr.e1rmKg, unit)} {unit}
                          {gain != null && gain > 0 ? (
                            <span className="text-ember-ink">
                              {" "}
                              · +{e1rmNumber(gain, unit)} {unit}
                            </span>
                          ) : null}
                        </>
                      )}
                    </p>
                  </div>
                  <ShareButton target={{ kind: "pr", record: pr }} label={`Share ${name} record`} />
                </motion.li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section aria-label="Scores" className="grid grid-cols-2 gap-3">
        <ScoreChange label="Strength" before={s.strength.before} after={s.strength.after} />
        <ScoreChange label="Credo" before={s.credo.before} after={s.credo.after} />
      </section>

      {s.next ? (
        <p className="text-15 text-text-2" aria-label="What's next">
          <span className="label-caps text-text-2">Next up</span>{" "}
          <span className="font-semibold text-text">{s.next.day.label}</span>
          <span className="text-13">
            {" "}
            · week {s.next.week}
            {s.next.isDeload ? " · deload" : ""}
          </span>
        </p>
      ) : null}

      {celebrate ? (
        <div className="overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border">
          <Disclosure title="Exercises" value={`${s.exercises.length}`}>
            <ExerciseList exercises={s.exercises} prIds={prIds} unit={unit} flush />
          </Disclosure>
          <Disclosure title="Volume" value={volumeText(s.volumeKg, unit)}>
            <SessionVolumeCard workout={workout} custom={data.customExercises} unit={unit} />
          </Disclosure>
          {workout.notes ? (
            <Disclosure title="Notes">
              <p className="text-15 whitespace-pre-line text-text-2">{workout.notes}</p>
            </Disclosure>
          ) : null}
        </div>
      ) : (
        <>
          <SessionVolumeCard workout={workout} custom={data.customExercises} unit={unit} />
          <section aria-label="Exercises">
            <h2 className="mb-3 label-caps text-text-2">Exercises</h2>
            <ExerciseList exercises={s.exercises} prIds={prIds} unit={unit} />
          </section>
          {workout.notes ? (
            <section aria-label="Notes">
              <h2 className="mb-2 label-caps text-text-2">Notes</h2>
              <p className="text-15 whitespace-pre-line text-text-2">{workout.notes}</p>
            </section>
          ) : null}
        </>
      )}

      {actions ? <div className="flex flex-col gap-2">{actions}</div> : null}
    </div>
  );
}

type SummaryExercise = {
  id: string;
  exerciseId: string;
  name: string;
  tracking: TrackingMode | undefined;
  sets: number;
  best: WorkoutSet;
  e1rm: number;
};

function ExerciseList({ exercises, prIds, unit, flush }: { exercises: SummaryExercise[]; prIds: Set<string>; unit: MassUnit; flush?: boolean }) {
  if (exercises.length === 0) {
    return <p className="rounded-card border border-dashed border-border px-4 py-6 text-15 text-text-2">No sets were checked off in this session.</p>;
  }
  return (
    <ul className={cn("overflow-hidden [&>*+*]:border-t [&>*+*]:border-border", flush ? "-mx-4" : "rounded-card border border-border bg-surface")}>
      {exercises.map((e) => (
        <li key={e.id} className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 truncate text-15 font-medium text-text">
              <span className="truncate">{e.name}</span>
              {prIds.has(e.exerciseId) ? (
                <span className="shrink-0 rounded-full bg-ember-tint px-1.5 py-0.5 text-11 font-semibold text-ember-ink">PR</span>
              ) : null}
            </p>
            <p className="text-13 text-text-2">
              {e.sets} {e.sets === 1 ? "set" : "sets"} · best <span className="font-mono">{setText(e.best, e.tracking, unit)}</span>
            </p>
          </div>
          {e.e1rm > 0 ? (
            <div className="shrink-0 text-right">
              <p className="font-mono text-15 text-text">{e1rmNumber(e.e1rm, unit)}</p>
              <p className="text-11 text-text-3">e1RM {unit}</p>
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** A row that opens its detail in place. */
function Disclosure({ title, value, children }: { title: string; value?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex min-h-13 w-full items-center gap-3 px-4 text-left active:bg-surface-2">
        <span className="flex-1 text-15 font-medium text-text">{title}</span>
        {value ? <span className="font-mono text-13 text-text-2">{value}</span> : null}
        <ChevronDown aria-hidden className={cn("size-[18px] text-text-3 transition-transform duration-150", open && "rotate-180")} />
      </button>
      {open ? <div className="px-4 pb-4">{children}</div> : null}
    </div>
  );
}

function ScoreChange({
  label,
  before,
  after,
}: {
  label: string;
  before: number | null;
  after: number | null;
}) {
  const delta = before != null && after != null ? after - before : null;
  return (
    <div className="rounded-card border border-border bg-surface px-4 py-3.5">
      <p className="label-caps text-text-2">{label}</p>
      <p className="mt-1.5 flex items-baseline gap-2">
        <span
          className={cn(
            "font-mono text-30 font-medium tracking-tight",
            after == null ? "text-text-3" : "text-text",
          )}
        >
          {after ?? "—"}
        </span>
        {delta != null ? (
          <span className={cn("font-mono text-13", delta > 0 ? "text-success-ink" : "text-text-2")}>
            {delta > 0 ? `+${delta}` : delta < 0 ? `${delta}` : "±0"}
          </span>
        ) : before == null && after != null ? (
          <span className="text-13 text-text-2">new</span>
        ) : null}
      </p>
    </div>
  );
}
