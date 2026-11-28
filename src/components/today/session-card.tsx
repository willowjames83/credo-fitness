"use client";

import Link from "next/link";
import { ChevronRight, Flame, Play, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useUserData } from "@/data/hooks";
import { DEFAULT_WARMUP_MINUTES, getExercise, type NextSession, type Workout } from "@/domain";
import type { PlannedSession } from "@/lib/session-plan";
import { BlockNote } from "@/components/workout/block-note";
import { layoffMessage } from "@/lib/programming";

const START = "/app/train/session?start=next";
/** The Train tab: the next session in full (every exercise, sets, reps and load), nothing started. */
const PREVIEW = "/app/train";

export function SessionCard({
  next,
  plan,
  active,
  doneToday,
  sessionsDone,
  planned,
  warmupPrompt,
}: {
  next: NextSession | null;
  /** The next session as Start builds it (shared with the Train hub). */
  plan: PlannedSession | null;
  active: Workout | null;
  doneToday: boolean;
  sessionsDone: number;
  planned: number;
  warmupPrompt: boolean;
}) {
  const { data } = useUserData();
  const custom = data.customExercises;

  if (active) {
    const done = active.exercises.reduce(
      (a, e) => a + e.sets.filter((s) => s.kind === "working" && s.completedAt).length,
      0,
    );
    const total = active.exercises.reduce(
      (a, e) => a + e.sets.filter((s) => s.kind === "working").length,
      0,
    );
    return (
      <Shell eyebrow="In progress">
        <h2 className="font-display display-tight text-30 text-text">{active.name}</h2>
        <p className="mt-1 text-15 text-text-2">
          <span className="font-mono">{done}</span> of <span className="font-mono">{total}</span>{" "}
          sets logged
        </p>
        <Button
          variant="ember"
          size="lg"
          block
          href="/app/train/session"
          leadingIcon={<RotateCcw />}
          className="mt-5"
        >
          Resume workout
        </Button>
      </Shell>
    );
  }

  if (!next || !plan) {
    return (
      <Shell eyebrow="Today's session">
        <h2 className="font-display display-tight text-30 text-text">No plan yet</h2>
        <p className="mt-1 text-15 text-text-2">Pick a program and Credo lines up each session.</p>
        <Button variant="ember" size="lg" block href="/app/train/programs" className="mt-4">
          Choose a program
        </Button>
      </Shell>
    );
  }

  const { minutes, workout } = plan;
  // Lead with the main lifts; warm-up style core work comes later in the list.
  const ranked = workout.exercises
    .map((e, i) => ({ e, i, def: getExercise(e.exerciseId, custom) }))
    .sort((a, b) => Number(!!b.def?.compound) - Number(!!a.def?.compound) || a.i - b.i);
  const top = ranked.slice(0, 2);
  const more = workout.exercises.length - top.length;
  const weekDone = sessionsDone >= planned;

  if (doneToday || weekDone) {
    return (
      <Shell eyebrow={doneToday ? "Done for today" : "Week complete"}>
        <h2 className="font-display display-tight text-30 text-text">Rest and recover</h2>
        <p className="mt-1 text-15 text-text-2">
          {doneToday
            ? "A walk or a mobility routine helps you recover."
            : `All ${planned} sessions done. Zone 2 and mobility still count.`}
        </p>
        <Link
          href={START}
          className="-mx-2 mt-2 flex min-h-11 items-center gap-2 rounded-control px-2 text-15 transition-colors hover:bg-surface-2/60 active:bg-surface-2"
        >
          <span className="min-w-0 flex-1 truncate text-text-2">
            Next: <span className="font-medium text-text">{next.day.label}</span>
          </span>
          <span className="text-13 font-medium text-text-2">Train anyway</span>
          <ChevronRight aria-hidden className="size-4 text-text-3" />
        </Link>
      </Shell>
    );
  }

  return (
    <Shell
      eyebrow="Today's session"
      badge={next.isDeload ? <Badge tone="neutral">Deload week</Badge> : null}
    >
      <h2 className="font-display display-tight text-30 text-text">{next.day.label}</h2>
      <p className="mt-0.5 text-15 text-text-2">
        Day <span className="font-mono">{next.dayIndex + 1}</span> of{" "}
        <span className="font-mono">{next.program.days.length}</span> ·{" "}
        <span className="font-mono">~{minutes}</span> min
        {plan.structure ? <> · {plan.structure}</> : null}
      </p>
      <BlockNote status={next.deload} variant="line" className="mt-1" />
      {layoffMessage(next.layoff) ? <p className="mt-1 text-13 text-text-2">{layoffMessage(next.layoff)}</p> : null}
      {/* The whole session, without starting it: the Train tab lists every exercise and its prescription. */}
      <Link
        href={PREVIEW}
        className="-mx-2 mt-1 flex min-h-11 items-center gap-2 rounded-control px-2 transition-colors hover:bg-surface-2/60 active:bg-surface-2"
      >
        <ul aria-label="Main lifts" className="flex min-w-0 flex-1 flex-wrap gap-x-1.5 text-13 text-text-2">
          {top.map(({ e, i, def }, n) => (
            <li key={`${e.exerciseId}-${i}`}>
              <span>{def?.name ?? e.exerciseId}</span>
              {n < top.length - 1 || more > 0 ? <span aria-hidden> ·</span> : null}
            </li>
          ))}
          {more > 0 ? <li className="text-text-3">+{more} more</li> : null}
        </ul>
        <span className="shrink-0 text-13 font-medium text-text-2">See workout</span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-text-3" />
      </Link>
      <Button variant="ember" size="lg" block href={START} leadingIcon={<Play />} className="mt-3">
        Start workout
      </Button>
      {warmupPrompt ? (
        <Link
          href="/app/train/stability?warmup=next"
          className="mt-1 -mb-2 flex min-h-11 items-center justify-center gap-2 rounded-control text-15 font-medium text-text-2 transition-colors hover:text-text"
        >
          <Flame aria-hidden className="size-4" />
          Warm up first · {DEFAULT_WARMUP_MINUTES} min
        </Link>
      ) : null}
    </Shell>
  );
}

function Shell({
  eyebrow,
  badge,
  children,
}: {
  eyebrow: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={eyebrow} className="rounded-card border border-border bg-surface p-5">
      <div className="mb-1.5 flex min-h-5 items-center justify-between gap-3">
        <span className="label-caps text-text-2">{eyebrow}</span>
        {badge}
      </div>
      {children}
    </section>
  );
}
