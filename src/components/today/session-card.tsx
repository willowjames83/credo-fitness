"use client";

import Link from "next/link";
import { ChevronRight, Flame, Play, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useUserData } from "@/data/hooks";
import { DEFAULT_WARMUP_MINUTES, getExercise, type NextSession, type Workout } from "@/domain";
import { targetText } from "@/components/workout/format";
import type { PlannedSession } from "@/lib/session-plan";
import { BlockNote } from "@/components/workout/block-note";
import { layoffMessage } from "@/lib/programming";

const START = "/app/train/session?start=next";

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
        <p className="mt-2 text-15 text-text-2">
          Pick a program and Credo will line up each session with loads that fit you.
        </p>
        <Button variant="primary" size="lg" block href="/app/train/programs" className="mt-5">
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
  const top = ranked.slice(0, 3);
  const more = workout.exercises.length - top.length;
  const weekDone = sessionsDone >= planned;
  const meta = (
    <p className="mt-1 text-15 text-text-2">
      Day{" "}
      <span className="font-mono">{next.dayIndex + 1}</span> of{" "}
      <span className="font-mono">{next.program.days.length}</span> ·{" "}
      <span className="font-mono">~{minutes}</span> min
      {plan.structure ? <> · {plan.structure}</> : null}
    </p>
  );

  if (doneToday || weekDone) {
    return (
      <Shell eyebrow={doneToday ? "Done for today" : "Week complete"}>
        <h2 className="font-display display-tight text-30 text-text">Rest and recover</h2>
        <p className="mt-2 text-15 text-text-2">
          {doneToday
            ? "Strength is logged for today. An easy walk or a mobility routine helps you recover."
            : `All ${planned} sessions are done this week. Zone 2 and mobility still count.`}
        </p>
        <Link
          href={START}
          className="mt-4 flex min-h-12 items-center gap-3 rounded-control border border-border px-3.5 transition-colors hover:border-border-strong active:bg-surface-2"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-13 text-text-3">Next session</span>
            <span className="block truncate text-15 font-medium text-text">{next.day.label}</span>
          </span>
          <span className="text-13 text-text-2">Train anyway</span>
          <ChevronRight aria-hidden className="size-[18px] text-text-3" />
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
      {meta}
      <BlockNote status={next.deload} variant="line" className="mt-1" />
      {layoffMessage(next.layoff) ? <p className="mt-2 text-13 text-text-2">{layoffMessage(next.layoff)}</p> : null}
      <ul className="mt-4 flex flex-col divide-y divide-border border-y border-border">
        {top.map(({ e, i, def }) => {
          return (
            <li
              key={`${e.exerciseId}-${i}`}
              className="flex items-baseline justify-between gap-3 py-2.5"
            >
              <span className="truncate text-15 text-text">{def?.name ?? e.exerciseId}</span>
              <span className="shrink-0 font-mono text-13 text-text-2">
                {targetText(e.target, def?.tracking)}
              </span>
            </li>
          );
        })}
      </ul>
      {more > 0 ? <p className="mt-2 text-13 text-text-3">+ {more} more</p> : null}
      <Button variant="ember" size="lg" block href={START} leadingIcon={<Play />} className="mt-5">
        Start workout
      </Button>
      {warmupPrompt ? (
        <Link
          href="/app/train/stability?warmup=next"
          className="mt-2 flex min-h-11 items-center justify-center gap-2 rounded-control text-15 font-medium text-text-2 transition-colors hover:text-text"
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
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="label-caps text-text-2">{eyebrow}</span>
        {badge}
      </div>
      {children}
    </section>
  );
}
