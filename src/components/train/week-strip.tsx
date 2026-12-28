"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { MovementPhoto } from "@/components/exercises/movement-photo";
import { fmtMinutes } from "@/components/progress/format";
import { cn } from "@/lib/cn";
import { workoutPhoto, type MovementPhoto as Photo } from "@/lib/movement-photos";
import { plannedWorkoutHref, type UpcomingSession } from "@/lib/session-plan";
import type { CustomExercise, WeekSessionsPlan, Workout } from "@/domain";

const dayFmt = new Intl.DateTimeFormat("en-GB", { weekday: "long" });
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/**
 * The strength sessions around today, side by side as photos: what is done this week (each opens
 * its session), then what is coming, this week and next (each opens the workout in full). Opens
 * scrolled to the first coming one. Used on Today and on Train.
 */
export function WeekStrip({
  week,
  upcoming,
  workouts,
  custom,
  hideNext,
  from,
  streak = 0,
  className,
}: {
  week: WeekSessionsPlan;
  /** The coming sessions as built (`upcomingSessions`). */
  upcoming: readonly UpcomingSession[];
  workouts: readonly Workout[];
  custom?: CustomExercise[];
  /** The next session already has its own card on this screen: show only the ones after it. */
  hideNext: boolean;
  /** This screen's path, for the way back. */
  from: string;
  /** Weeks in a row with training; Progress owns the full consistency view. */
  streak?: number;
  className?: string;
}) {
  const coming = hideNext ? upcoming.filter((u) => u.status !== "next") : upcoming;
  const scroller = useRef<HTMLOListElement>(null);
  const first = useRef<HTMLLIElement>(null);
  const firstId = coming[0]?.day.id;
  // What is done sits to the left, one swipe back; what is coming is what you see.
  useLayoutEffect(() => {
    if (!scroller.current || !first.current) return;
    const gutter = parseFloat(getComputedStyle(scroller.current).paddingLeft) || 0;
    scroller.current.scrollLeft = first.current.offsetLeft - gutter;
  }, [firstId, week.done.length]);

  if (week.done.length + coming.length === 0) return null;
  return (
    <section aria-labelledby="your-workouts" className={className}>
      <div className="flex items-baseline justify-between gap-3 pb-2">
        <h2 id="your-workouts" className="label-caps text-text-2">
          Your workouts
        </h2>
        <p className="text-13 text-text-2">
          <span data-testid="week-strip-count">
            <span className="font-mono text-text">{week.done.length}</span> of <span className="font-mono text-text">{Math.max(week.planned, week.done.length)}</span> this week
          </span>
          {streak > 1 ? (
            <>
              {" "}
              · <span className="font-mono text-text">{streak}</span>-week streak
            </>
          ) : null}
        </p>
      </div>
      {/* Bleeds to the screen edge so a cut-off tile shows there is more to scroll to. */}
      <ol
        ref={scroller}
        aria-label="Workouts"
        className="relative -mx-gutter flex snap-x snap-mandatory scroll-px-gutter gap-2 overflow-x-auto px-gutter pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        data-testid="week-strip"
      >
        {week.done.map((s) => {
          const workout = workouts.find((w) => w.id === s.workoutId);
          return (
            <li key={s.workoutId} className={TILE_BOX}>
              <Tile
                href={`/app/progress/history/${encodeURIComponent(s.workoutId)}`}
                photo={workout ? workoutPhoto(workout, custom) : null}
                title={s.name}
                meta={[s.durationS ? fmtMinutes(s.durationS) : null, plural(s.workingSets, "set")]}
              >
                <span className="flex items-center gap-1.5 text-13 text-text-2">
                  <span aria-hidden className="flex size-4 items-center justify-center rounded-full bg-success text-bg">
                    <Check className="size-2.5" strokeWidth={4} />
                  </span>
                  <span>
                    Done <span className="sr-only">on </span>
                    {dayFmt.format(s.startedAt)}
                  </span>
                </span>
              </Tile>
            </li>
          );
        })}
        {coming.map((u, i) => (
          <li key={u.day.id} ref={i === 0 ? first : undefined} className={TILE_BOX}>
            <Tile
              href={u.status === "next" ? "/app/train" : plannedWorkoutHref(u.day.id, from)}
              photo={u.lead?.photo ?? null}
              title={u.label}
              meta={[`~${u.minutes} min`, plural(u.workout.exercises.length, "exercise")]}
            >
              <span className="text-13 text-text-2">{!u.thisWeek ? "Next week" : u.status === "next" ? "Next" : "Later this week"}</span>
            </Tile>
          </li>
        ))}
      </ol>
    </section>
  );
}

const TILE_BOX = "w-[62%] max-w-64 shrink-0 snap-start sm:w-56";

/** One session as a photo you can open. Dark in both themes, like every photo with text on it. */
function Tile({ href, photo, title, meta, children }: { href: string; photo: Photo | null; title: string; meta: (string | null)[]; children: ReactNode }) {
  return (
    <Link
      href={href}
      data-theme="dark"
      className="relative isolate flex h-48 flex-col justify-end overflow-hidden rounded-card border border-border bg-surface text-text transition-transform duration-150 active:scale-[0.98]"
    >
      {photo ? <MovementPhoto photo={photo} className="absolute inset-0 -z-10 size-full" /> : null}
      <span className={cn("flex flex-col px-4 pt-12 pb-3.5", photo && "bg-linear-to-t from-bg/95 via-bg/80 via-60% to-transparent")}>
        {children}
        <span className="mt-0.5 truncate text-17 font-semibold text-text">{title}</span>
        <span className="truncate font-mono text-13 text-text-2">{meta.filter(Boolean).join(" · ")}</span>
      </span>
    </Link>
  );
}
