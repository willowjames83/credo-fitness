"use client";

import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { Button, SectionHeader, toast } from "@/components/ui";
import { cn } from "@/lib/cn";
import { addDaysToKey, parseDayKey, type BodyMetric, type DayKey, type ExtraCategory } from "@/domain";
import { CheckinSheet } from "./checkin-sheet";
import { CHECKINS, checkinText, checkinValue, checkinsOf, type CheckinKind } from "./kinds";
import { clearCheckin, setCheckin } from "./store";

const dayFmt = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });
const DAYS = 7;

type Numeric = Exclude<CheckinKind, "journal">;

/**
 * A daily category's log on its page: the primary Log button, then the last 7 days, each day's
 * value a button that edits it (an unlogged day shows +).
 */
export function CategoryLog({ category, metrics, today }: { category: ExtraCategory; metrics: readonly BodyMetric[]; today: DayKey }) {
  const kinds = checkinsOf(category);
  const [sheet, setSheet] = useState<{ kind: Numeric; day: DayKey; open: boolean }>({ kind: kinds.find((k): k is Numeric => k !== "journal") ?? "sleep", day: today, open: false });
  const days = Array.from({ length: DAYS }, (_, i) => addDaysToKey(today, -i));
  const toggleJournal = (day: DayKey, done: boolean) => {
    if (done) void clearCheckin(metrics, "journal", day);
    else void setCheckin(metrics, "journal", day, 1).then(() => toast({ title: day === today ? "Journaled today" : "Journal entry added", type: "success" }));
  };
  const primary = kinds.find((k): k is Numeric => k !== "journal")!;
  return (
    <section aria-labelledby="category-log">
      <div className="flex flex-wrap gap-2">
        <Button variant="ember" size="lg" className="min-w-0 flex-1" leadingIcon={<Plus />} aria-label={category === "mind" ? "Log meditation" : undefined} onClick={() => setSheet({ kind: primary, day: today, open: true })}>
          {category === "mind" ? "Meditation" : `Log ${CHECKINS[primary].title.toLowerCase()}`}
        </Button>
        {kinds.includes("journal") ? (
          <Button
            variant="secondary"
            size="lg"
            className="min-w-0 flex-1"
            aria-label="Journal today"
            aria-pressed={checkinValue(metrics, "journal", today) != null}
            leadingIcon={checkinValue(metrics, "journal", today) != null ? <Check /> : <Plus />}
            onClick={() => toggleJournal(today, checkinValue(metrics, "journal", today) != null)}
          >
            {checkinValue(metrics, "journal", today) != null ? "Journaled" : "Journal"}
          </Button>
        ) : null}
      </div>

      <SectionHeader className="mt-8" title={<span id="category-log">Last 7 days</span>} />
      <ul className="overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border" data-testid="category-days">
        {days.map((day, i) => (
          <li key={day} className="flex min-h-13 items-center gap-2 py-1 pr-2 pl-4">
            <span className="min-w-0 flex-1 truncate text-15 text-text">{i === 0 ? "Today" : i === 1 ? "Yesterday" : dayFmt.format(parseDayKey(day))}</span>
            {kinds.map((kind) => {
              const spec = CHECKINS[kind];
              const value = checkinValue(metrics, kind, day);
              const done = value != null;
              const when = i === 0 ? "today" : i === 1 ? "yesterday" : dayFmt.format(parseDayKey(day));
              return (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={kind === "journal" ? done : undefined}
                  aria-label={kind === "journal" ? `Journal, ${when}` : done ? `${spec.title} ${when}: ${checkinText(metrics, kind, day, value).spoken}. Change` : `Log ${spec.title.toLowerCase()} for ${when}`}
                  onClick={() => (kind === "journal" ? toggleJournal(day, done) : setSheet({ kind, day, open: true }))}
                  className={cn(
                    "flex min-h-11 min-w-16 items-center justify-center gap-1.5 rounded-control px-3 font-mono text-15 transition-colors active:bg-surface-2",
                    done ? "text-text" : "text-text-3",
                  )}
                >
                  {done ? (
                    kind === "journal" ? (
                      <>
                        <Check aria-hidden className="size-4 text-success-ink" strokeWidth={3} />
                        <span className="font-sans text-13 text-text-2">Journal</span>
                      </>
                    ) : (
                      checkinText(metrics, kind, day, value).shown
                    )
                  ) : (
                    <>
                      <Plus aria-hidden className="size-4" />
                      {kinds.length > 1 ? <span className="font-sans text-13">{spec.label}</span> : null}
                    </>
                  )}
                </button>
              );
            })}
          </li>
        ))}
      </ul>

      <CheckinSheet open={sheet.open} onOpenChange={(o) => setSheet((s) => ({ ...s, open: o }))} kind={sheet.kind} metrics={metrics} day={sheet.day} />
    </section>
  );
}
