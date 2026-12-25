import Link from "next/link";
import { Check, ChevronRight } from "lucide-react";
import { muscleLabel } from "@/components/exercises/labels";
import { fmtMinutes } from "@/components/progress/format";
import { cn } from "@/lib/cn";
import type { WeekSessionsPlan } from "@/domain";

const dayFmt = new Intl.DateTimeFormat("en-GB", { weekday: "long" });
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/**
 * The week's strength sessions, side by side: what is done (each opens its session), the next
 * one (opens the Train tab, where it can be previewed and started) and what is still to come
 * (opens the plan). Scrolls sideways when they do not fit. Nothing with no sessions to show.
 */
export function WeekStrip({
  week,
  nextMinutes,
  streak,
  className,
}: {
  week: WeekSessionsPlan;
  nextMinutes: number | null;
  /** Weeks in a row with training; Progress owns the full consistency view. */
  streak: number;
  className?: string;
}) {
  const count = week.done.length + week.upcoming.length;
  if (count === 0) return null;
  // `relative` keeps a tile's screen-reader-only text inside the strip, so tiles scrolled out of
  // view never widen the page.
  const tile = "relative flex min-h-28 w-[62%] max-w-64 shrink-0 snap-start flex-col justify-between gap-3 rounded-card border p-4 transition-colors sm:w-56";
  return (
    <section aria-labelledby="your-week" className={className}>
      <div className="flex items-baseline justify-between gap-3 pb-2">
        <h2 id="your-week" className="label-caps text-text-2">
          Your week
        </h2>
        <p className="text-13 text-text-2">
          <span data-testid="week-strip-count">
            <span className="font-mono text-text">{week.done.length}</span> of <span className="font-mono text-text">{Math.max(week.planned, week.done.length)}</span> done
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
        aria-label="This week's sessions"
        className="-mx-gutter flex snap-x snap-mandatory scroll-px-gutter gap-2 overflow-x-auto px-gutter pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        data-testid="week-strip"
      >
        {week.done.map((s) => (
          <li key={s.workoutId} className="contents">
            <Link href={`/app/progress/history/${encodeURIComponent(s.workoutId)}`} className={cn(tile, "border-border bg-surface hover:bg-surface-2/60 active:bg-surface-2")}>
              <span className="flex items-center gap-2 text-13 text-text-2">
                <span aria-hidden className="flex size-5 items-center justify-center rounded-full bg-success text-bg">
                  <Check className="size-3" strokeWidth={3.5} />
                </span>
                <span>
                  Done <span className="sr-only">on </span>
                  {dayFmt.format(s.startedAt)}
                </span>
              </span>
              <span>
                <span className="block truncate text-17 font-semibold text-text">{s.name}</span>
                <span className="block truncate font-mono text-13 text-text-2">
                  {[s.durationS ? fmtMinutes(s.durationS) : null, plural(s.exercises, "exercise"), plural(s.workingSets, "set")].filter(Boolean).join(" · ")}
                </span>
              </span>
            </Link>
          </li>
        ))}
        {week.upcoming.map((u) => {
          const next = u.status === "next";
          return (
            <li key={u.dayId} className="contents">
              <Link
                href={next ? "/app/train" : `/app/train/programs/${encodeURIComponent(u.programId)}`}
                className={cn(tile, next ? "border-text bg-surface active:bg-surface-2" : "border-dashed border-border-strong bg-transparent active:bg-surface-2")}
              >
                <span className="flex items-center justify-between gap-2 text-13">
                  <span className={cn("label-caps", next ? "text-ember-ink" : "text-text-2")}>{next ? (week.weekComplete ? "Next week" : "Next") : "Later this week"}</span>
                  <ChevronRight aria-hidden className="size-4 text-text-3" />
                </span>
                <span>
                  <span className="block truncate text-17 font-semibold text-text">{u.label}</span>
                  {u.focus.length > 0 ? <span className="block truncate text-13 text-text-2">{u.focus.slice(0, 4).map(muscleLabel).join(", ")}</span> : null}
                  <span className="block truncate font-mono text-13 text-text-2">
                    {[next && nextMinutes ? `~${nextMinutes} min` : null, plural(u.exercises, "exercise"), next && nextMinutes ? null : plural(u.sets, "set")].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
