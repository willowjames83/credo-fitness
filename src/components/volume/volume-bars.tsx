"use client";

import { bandStatus, type BandStatus } from "@/domain";
import { ArrowDown, ArrowUp, Check, ChevronRight, Minus } from "lucide-react";
import type { MuscleGroup } from "@/domain";
import { muscleLabel } from "@/components/exercises/labels";
import { cn } from "@/lib/cn";
import { BAND_STATUS_LABEL, musclesByRegion, setsNumber } from "@/lib/programming";

export interface VolumeRow {
  muscle: MuscleGroup;
  /** Hard sets (the marker). For planned-vs-logged, the sets logged so far. */
  sets: number;
  /** Weekly band. `max` 0 = left out. */
  min: number;
  max: number;
  /** Planned-vs-logged: what the rest of the week adds on top of `sets`. */
  remaining?: number;
  /** Planned-vs-logged: the plan's full week (shown as "6 of 12"). */
  planned?: number;
  excluded?: boolean;
}

/**
 * Weekly hard sets per muscle against the target band: a horizontal bar with the band shaded,
 * a fill and marker for the value, and the status in words and a glyph (never colour alone).
 * Rows are sorted by body region. `compact` tightens the rows and drops the status words; `row`
 * is the same single line at touch height (44 px) for tappable lists.
 */
export function VolumeBars({
  rows,
  variant = "full",
  onSelect,
  label,
  hideEmpty = false,
  statusFrom = "value",
}: {
  rows: readonly VolumeRow[];
  variant?: "compact" | "row" | "full";
  /** Tap a muscle (e.g. to see its contributors). */
  onSelect?: (muscle: MuscleGroup) => void;
  label: string;
  /** Hide muscles with nothing planned and nothing logged (left-out muscles always hide). */
  hideEmpty?: boolean;
  /** Judge the status on the value, or on the projected week (value + remaining). */
  statusFrom?: "value" | "projected";
}) {
  const order = musclesByRegion();
  const sorted = [...rows]
    .filter((r) => !(r.excluded || r.max <= 0) || r.sets > 0)
    .filter((r) => !hideEmpty || r.sets > 0 || (r.remaining ?? 0) > 0 || (r.planned ?? 0) > 0)
    .sort((a, b) => order.indexOf(a.muscle) - order.indexOf(b.muscle));
  const scale = Math.max(4, ...sorted.map((r) => Math.max(r.max * 1.25, r.sets + (r.remaining ?? 0), r.planned ?? 0)));
  const compact = variant === "compact" || variant === "row";
  const row = variant === "row";

  return (
    <ul aria-label={label} className={cn("flex flex-col", row ? "gap-0" : compact ? "gap-0.5" : "gap-1")}>
      {sorted.map((r) => {
        const projected = r.sets + (r.remaining ?? 0);
        const judged = statusFrom === "projected" ? projected : r.sets;
        const status = bandStatus(judged, r.min, r.max, r.excluded);
        const pct = (n: number) => `${Math.min(100, (n / scale) * 100)}%`;
        const summary =
          r.planned != null
            ? `${muscleLabel(r.muscle)}: ${setsNumber(r.sets)} of ${setsNumber(r.planned)} planned sets logged${r.remaining ? `, ${setsNumber(r.remaining)} still to come` : ""}. Band ${setsNumber(r.min)} to ${setsNumber(r.max)}. ${BAND_STATUS_LABEL[status]}.`
            : `${muscleLabel(r.muscle)}: ${setsNumber(r.sets)} hard sets a week, band ${setsNumber(r.min)} to ${setsNumber(r.max)}. ${BAND_STATUS_LABEL[status]}.`;
        const bar = (
          <span aria-hidden className={cn("relative block min-w-0 rounded-full bg-surface-2", compact ? "h-2 min-w-10 flex-1" : "h-2.5 w-full shrink-0")}>
            {r.max > 0 ? (
              <span className="absolute inset-y-0 rounded-full bg-border-strong/45" style={{ left: pct(r.min), width: `calc(${pct(r.max)} - ${pct(r.min)})` }} />
            ) : null}
            {r.remaining ? <span className="absolute inset-y-0 left-0 rounded-full bg-strength-track" style={{ width: pct(projected) }} /> : null}
            <span className="absolute inset-y-0 left-0 rounded-full bg-strength" style={{ width: pct(r.sets) }} />
            {r.max > 0 ? (
              <span
                className="absolute -inset-y-[3px] rounded-full border border-text-3/70"
                style={{ left: pct(r.min), width: `calc(${pct(r.max)} - ${pct(r.min)})` }}
              />
            ) : null}
            <span
              className={cn("absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-strength", compact ? "size-2.5" : "size-3.5")}
              style={{ left: pct(r.sets) }}
            />
          </span>
        );
        const value = (
          <span className={cn("shrink-0 text-right font-mono text-text", row ? "w-9 text-15" : compact ? "w-[64px] text-13" : "text-15")}>
            {setsNumber(r.sets)}
            {r.planned != null ? <span className="text-text-3">/{setsNumber(r.planned)}</span> : null}
            {!compact && r.planned == null ? <span className="text-13 text-text-3"> / {setsNumber(r.min)}–{setsNumber(r.max)}</span> : null}
          </span>
        );
        const chevron = onSelect && !row ? <ChevronRight aria-hidden className="-mr-1 size-4 shrink-0 text-text-3" /> : null;
        const body = compact ? (
          <>
            <span className={cn("shrink-0 truncate text-text", row ? "w-[76px] text-15 min-[375px]:w-[92px]" : "w-[84px] text-13")}>{muscleLabel(r.muscle)}</span>
            {bar}
            {value}
            <StatusMark status={status} compact />
            {chevron}
          </>
        ) : (
          <span className="flex w-full min-w-0 flex-col gap-1.5 py-1.5">
            <span className="flex items-baseline gap-3">
              <span className="min-w-0 flex-1 truncate text-15 text-text">{muscleLabel(r.muscle)}</span>
              {value}
              <StatusMark status={status} compact={false} />
              {chevron}
            </span>
            {bar}
          </span>
        );
        const cls = cn("flex w-full items-center gap-3 rounded-control text-left", row ? "min-h-11" : compact ? "min-h-8" : "min-h-12", onSelect && "-mx-2 px-2 active:bg-surface-2");
        return (
          <li key={r.muscle} data-muscle={r.muscle} data-status={status}>
            {onSelect ? (
              <button type="button" className={cls} onClick={() => onSelect(r.muscle)} aria-label={`${summary} Show exercises`}>
                {body}
              </button>
            ) : (
              <div className={cls} role="group" aria-label={summary}>
                {body}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function StatusMark({ status, compact }: { status: BandStatus; compact: boolean }) {
  const Icon = status === "below" ? ArrowDown : status === "above" ? ArrowUp : status === "in" ? Check : Minus;
  return (
    <span
      className={cn(
        "flex shrink-0 items-center gap-1",
        compact ? "w-5 justify-center" : "w-[70px]",
        status === "in" ? "text-text-2" : status === "excluded" ? "text-text-3" : "text-warning-ink",
      )}
    >
      <Icon aria-hidden className="size-3.5 shrink-0" strokeWidth={2.5} />
      {compact ? null : <span className="text-13">{BAND_STATUS_LABEL[status]}</span>}
    </span>
  );
}

/** The legend: band, value, still to come. */
export function VolumeLegend({ remaining = false }: { remaining?: boolean }) {
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-13 text-text-2">
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="h-2 w-5 rounded-full bg-border-strong/45" /> Target band
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="h-2 w-5 rounded-full bg-strength" /> {remaining ? "Logged" : "Hard sets"}
      </span>
      {remaining ? (
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-2 w-5 rounded-full bg-strength-track" /> Still to come
        </span>
      ) : null}
    </p>
  );
}

/** "Hard set" and the 0.5 rule, said once. */
export function HardSetNote({ className }: { className?: string }) {
  return (
    <p className={cn("text-13 text-text-2", className)}>
      A <span className="font-semibold text-text">hard set</span> is a working set taken within about 4 reps of failure. It counts 1 for each muscle that drives the lift and ½ for each muscle that helps — a row is 1 back set and ½ for the biceps and the traps; a squat is 1 for the quads and ½ for the glutes. A metcon set counts half. Warm-ups, the McGill primer, power work and runs don’t count.
    </p>
  );
}
