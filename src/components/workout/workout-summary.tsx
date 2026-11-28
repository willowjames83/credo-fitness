"use client";

import { useMemo, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowUp, Trophy } from "lucide-react";
import { ShareButton } from "@/components/share";
import { Disclosure } from "@/components/ui/disclosure";
import {
  computeScores,
  getExercise,
  nextSession,
  nextTimeSteps,
  sessionOutcome,
  type ExerciseOutcome,
  type MassUnit,
  type UserData,
  type Workout,
} from "@/domain";
import { cn } from "@/lib/cn";
import { blockLine } from "@/lib/programming";
import { SessionVolumeCard } from "@/components/volume/session-volume";
import { durationText, nextStepText, recordText, setText, summaryHeadline, volumeText } from "./format";

const dateFmt = new Intl.DateTimeFormat("en-GB", { weekday: "long", month: "long", day: "numeric" });

/** At most this many "goes up next time" rows before the rest fold into one. */
const NEXT_ROWS = 4;

export interface WorkoutSummaryProps {
  /** A completed workout. */
  workout: Workout;
  /** The user's data (the workout is merged in if the snapshot predates it). */
  data: UserData;
  unit: MassUnit;
  /** The just-finished moment: show what's next and animate the records. */
  celebrate?: boolean;
  /** Footer actions (e.g. Done). */
  actions?: ReactNode;
  className?: string;
}

/**
 * The payoff after a session, on one screen: what happened (targets, records, against last
 * time), what goes up next time (the engine's own next targets), and what's next. Exercises,
 * the week's hard sets and notes are one tap down. Every number is computed from the log.
 */
export function WorkoutSummary({ workout, data, unit, celebrate = false, actions, className }: WorkoutSummaryProps) {
  const reduced = useReducedMotion();
  const merged = useMemo<UserData>(() => {
    const others = data.workouts.filter((w) => w.id !== workout.id);
    return { ...data, workouts: [...others, workout] };
  }, [data, workout]);

  const s = useMemo(() => {
    const end = workout.endedAt ?? workout.startedAt;
    const outcome = sessionOutcome(merged, workout.id);
    const before = computeScores(merged, workout.startedAt - 1);
    const after = computeScores(merged, end + 1);
    const next = celebrate ? nextSession(merged, end + 1) : null;
    return {
      outcome,
      strength: { before: before.pillars.strength.score, after: after.pillars.strength.score },
      credo: { before: before.credo, after: after.credo },
      next: next ? { label: next.day.label, block: blockLine(next.deload) } : null,
    };
  }, [workout, merged, celebrate]);

  const o = s.outcome;
  const custom = data.customExercises;
  const nameOf = (id: string) => getExercise(id, custom)?.name ?? id;
  const perSide = (id: string) => !!getExercise(id, custom)?.perSide;
  const steps = o ? nextTimeSteps(o.exercises) : [];
  const rise = (i: number) =>
    celebrate && !reduced ? { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.12 + i * 0.05, duration: 0.3, ease: [0.22, 1, 0.36, 1] as const } } : {};

  const facts = o
    ? [durationText(o.durationS), `${o.workingSets} working ${o.workingSets === 1 ? "set" : "sets"}`, o.volumeKg > 0 ? volumeText(o.volumeKg, unit) : null].filter(Boolean).join(" · ")
    : null;

  return (
    <div className={cn("flex flex-col gap-6", className)}>
      <header>
        <p className="label-caps text-text-2">{dateFmt.format(workout.startedAt)}</p>
        <h1 className="mt-2 font-display display-tight text-44 text-text text-balance">{celebrate ? "Session done" : workout.name}</h1>
        <p className="mt-1 text-15 text-text-2">
          {celebrate ? <span className="text-text">{workout.name}</span> : null}
          {celebrate && facts ? " · " : null}
          {facts ? <span className="font-mono text-13">{facts}</span> : null}
        </p>
      </header>

      {o ? (
        <motion.p {...rise(0)} className="text-17 font-medium text-text text-balance" data-testid="summary-headline">
          {summaryHeadline(o)}
        </motion.p>
      ) : (
        <p className="rounded-card border border-dashed border-border px-4 py-6 text-15 text-text-2">No sets were checked off in this session.</p>
      )}

      {o && o.records.length > 0 ? (
        <section aria-labelledby="summary-records">
          <h2 id="summary-records" className="mb-2 label-caps text-ember-ink">
            {o.records.length === 1 ? "New record" : `${o.records.length} new records`}
          </h2>
          <ul className="overflow-hidden rounded-card border border-ember/40 bg-ember-tint [&>*+*]:border-t [&>*+*]:border-ember/20">
            {o.records.map((pr, i) => {
              const name = nameOf(pr.exerciseId);
              const rec = recordText(pr, unit);
              const tracking = getExercise(pr.exerciseId, custom)?.tracking;
              return (
                <motion.li key={pr.exerciseId} {...rise(i + 1)} className="flex items-center gap-3 py-2.5 pr-1.5 pl-4">
                  <Trophy aria-hidden className="size-[18px] shrink-0 text-ember-ink" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-15 font-semibold text-text">{name}</p>
                    <p className="text-13 text-text-2">
                      <span className="font-mono">{setText(pr.set, tracking, unit, { withUnit: true })}</span>
                      {" · "}
                      <span className="font-mono">{rec.value}</span> {rec.label}
                      {rec.gain ? <span className="font-mono text-ember-ink"> {rec.gain}</span> : null}
                    </p>
                  </div>
                  <ShareButton target={{ kind: "pr", record: pr }} label={`Share ${name} record`} />
                </motion.li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {steps.length > 0 ? (
        <section aria-labelledby="summary-next-time" data-testid="summary-next-time">
          <h2 id="summary-next-time" className="mb-2 label-caps text-text-2">
            Goes up next time
          </h2>
          <ul className="overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border">
            {steps.slice(0, NEXT_ROWS).map((e) => (
              <NextRow key={e.workoutExerciseId} name={nameOf(e.exerciseId)} text={nextStepText(e.next!, unit, perSide(e.exerciseId))} />
            ))}
            {steps.length > NEXT_ROWS ? (
              <li>
                <Disclosure title={`${steps.length - NEXT_ROWS} more`} contentClassName="px-0 pb-0">
                  <ul className="[&>*]:border-t [&>*]:border-border">
                    {steps.slice(NEXT_ROWS).map((e) => (
                      <NextRow key={e.workoutExerciseId} name={nameOf(e.exerciseId)} text={nextStepText(e.next!, unit, perSide(e.exerciseId))} />
                    ))}
                  </ul>
                </Disclosure>
              </li>
            ) : null}
          </ul>
        </section>
      ) : null}

      <div className="overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border">
        {o ? (
          <Disclosure title="Exercises" value={`${o.exercises.length}`} contentClassName="px-0 pb-0">
            <ExerciseList exercises={o.exercises} unit={unit} nameOf={nameOf} />
          </Disclosure>
        ) : null}
        {o ? (
          <Disclosure
            title="This week"
            value={
              <span data-testid="summary-week">
                {o.week.plannedHardSets ? `${fmtSets(o.week.hardSets)} of ${fmtSets(o.week.plannedHardSets)}` : fmtSets(o.week.hardSets)} hard sets
              </span>
            }
          >
            <SessionVolumeCard workout={workout} custom={custom} unit={unit} />
          </Disclosure>
        ) : null}
        <StaticRow title="Scores">
          <ScoreText label="Strength" before={s.strength.before} after={s.strength.after} />
          <span aria-hidden className="text-text-3">
            {" · "}
          </span>
          <ScoreText label="Credo" before={s.credo.before} after={s.credo.after} />
        </StaticRow>
        {s.next ? (
          <StaticRow title="Next up">
            <span className="text-text">{s.next.label}</span>
            {s.next.block ? <span data-testid="summary-next-week"> · {s.next.block.title}</span> : null}
          </StaticRow>
        ) : null}
        {workout.notes ? (
          <Disclosure title="Notes">
            <p className="text-15 whitespace-pre-line text-text-2">{workout.notes}</p>
          </Disclosure>
        ) : null}
      </div>

      {actions ? <div className="flex flex-col gap-2">{actions}</div> : null}
    </div>
  );
}

const fmtSets = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function NextRow({ name, text }: { name: string; text: string }) {
  return (
    <li className="flex min-h-13 items-center gap-3 px-4 py-2.5">
      <ArrowUp aria-hidden className="size-4 shrink-0 text-success-ink" />
      <span className="min-w-0 flex-1 truncate text-15 text-text">{name}</span>
      <span className="shrink-0 font-mono text-15 text-text">{text}</span>
    </li>
  );
}

function StaticRow({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-13 items-center justify-between gap-3 px-4 py-2.5">
      <span className="shrink-0 text-15 font-medium text-text">{title}</span>
      <span className="min-w-0 truncate text-right text-15 text-text-2">{children}</span>
    </div>
  );
}

function ScoreText({ label, before, after }: { label: string; before: number | null; after: number | null }) {
  const delta = before != null && after != null ? after - before : null;
  return (
    <span>
      {label} <span className="font-mono text-text">{after ?? "—"}</span>
      {delta != null && delta !== 0 ? (
        <span className={cn("font-mono text-13", delta > 0 ? "text-success-ink" : "text-text-2")}> {delta > 0 ? `+${delta}` : delta}</span>
      ) : before == null && after != null ? (
        <span className="text-13"> new</span>
      ) : null}
    </span>
  );
}

function ExerciseList({ exercises, unit, nameOf }: { exercises: ExerciseOutcome[]; unit: MassUnit; nameOf: (id: string) => string }) {
  return (
    <ul className="[&>*]:border-t [&>*]:border-border">
      {exercises.map((e) => (
        <li key={e.workoutExerciseId} className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-15 font-medium text-text">{nameOf(e.exerciseId)}</p>
            <p className="text-13 text-text-2">
              {e.sets} {e.sets === 1 ? "set" : "sets"} · best <span className="font-mono">{setText(e.best, e.tracking, unit, { withUnit: true })}</span>
              {e.targets.total > 0 ? (
                <>
                  {" · "}
                  <span className="font-mono">
                    {e.targets.hit}/{e.targets.total}
                  </span>{" "}
                  on target
                </>
              ) : null}
            </p>
          </div>
          {e.record ? (
            <span className="shrink-0 rounded-full bg-ember-tint px-2 py-0.5 text-11 font-semibold text-ember-ink">Record</span>
          ) : e.vsLast === "better" ? (
            <span className="shrink-0 text-13 font-medium text-success-ink">Beat last time</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
