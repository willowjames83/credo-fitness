"use client";

import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { toast } from "@/components/ui";
import { PILLAR_META } from "@/components/progress/pillar-meta";
import { cn } from "@/lib/cn";
import type { BodyMetric, DayKey, ScoreCategory } from "@/domain";
import { CheckinSheet } from "./checkin-sheet";
import { CHECKINS, checkinText, checkinValue, checkinsFor, type CheckinKind } from "./kinds";
import { clearCheckin, setCheckin } from "./store";

/**
 * Today's check-ins for the categories that count: one chip each, showing today's value once it
 * is logged. A chip opens its two-tap sheet; Journal is a single tap (again to undo). Renders
 * nothing when no daily category is on.
 */
export function DailyCheckin({
  enabled,
  metrics,
  today,
  className,
}: {
  enabled: readonly ScoreCategory[];
  metrics: readonly BodyMetric[];
  today: DayKey;
  className?: string;
}) {
  const kinds = checkinsFor(enabled);
  // The sheet stays mounted (it animates closed), remembering which check-in it last showed.
  const [sheet, setSheet] = useState<{ kind: Exclude<CheckinKind, "journal">; open: boolean }>({ kind: "sleep", open: false });
  if (kinds.length === 0) return null;
  return (
    <section aria-label="Daily check-in" className={className}>
      <ul className="flex flex-wrap gap-2" data-testid="daily-checkin">
        {kinds.map((kind) => {
          const spec = CHECKINS[kind];
          const value = checkinValue(metrics, kind, today);
          const done = value != null;
          return (
            <li key={kind}>
              <button
                type="button"
                aria-haspopup={kind === "journal" ? undefined : "dialog"}
                aria-pressed={kind === "journal" ? done : undefined}
                aria-label={kind === "journal" ? "Journal" : done ? `${spec.label}: ${checkinText(metrics, kind, today, value).spoken} today. Change` : `Log ${spec.label.toLowerCase()}`}
                onClick={() => {
                  if (kind !== "journal") return setSheet({ kind, open: true });
                  if (done) void clearCheckin(metrics, "journal", today);
                  else void setCheckin(metrics, "journal", today, 1).then(() => toast({ title: "Journaled today", type: "success" }));
                }}
                className={cn(
                  "flex min-h-11 items-center gap-2 rounded-full border px-3.5 text-15 transition-colors",
                  done ? "border-transparent bg-surface-2 text-text" : "border-border bg-surface text-text-2 active:bg-surface-2",
                )}
              >
                <span aria-hidden className={cn("size-2 shrink-0 rounded-full", PILLAR_META[spec.category].dot)} />
                <span className="font-medium">{spec.label}</span>
                {done ? (
                  kind === "journal" ? (
                    <Check aria-hidden className="size-4 text-success-ink" strokeWidth={3} />
                  ) : (
                    <span className="font-mono text-13 text-text-2">{checkinText(metrics, kind, today, value).shown}</span>
                  )
                ) : (
                  <Plus aria-hidden className="size-4 text-text-3" />
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <CheckinSheet open={sheet.open} onOpenChange={(o) => setSheet((s) => ({ ...s, open: o }))} kind={sheet.kind} metrics={metrics} />
    </section>
  );
}
