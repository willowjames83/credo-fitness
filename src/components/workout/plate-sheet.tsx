"use client";

import { useState } from "react";
import { Sheet } from "@/components/ui/sheet";
import { fromDisplayMass, platesFor, PLATES, type MassUnit, type PlateBreakdown } from "@/domain";
import { cn } from "@/lib/cn";

const BARS: Record<MassUnit, number[]> = { lb: [45, 35, 15], kg: [20, 15, 10] };
const TRAP_BARS: Record<MassUnit, number[]> = { lb: [55, 45, 60], kg: [25, 20, 27.5] };

/** Plate calculator: what to put on each side of the bar for a target load. */
export function PlateSheet({
  open,
  onOpenChange,
  totalKg,
  unit,
  exerciseName,
  trapBar,
}: {
  /** Trap/hex bars are heavier than a standard bar. */
  trapBar?: boolean;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  totalKg: number;
  unit: MassUnit;
  exerciseName?: string;
}) {
  const bars = (trapBar ? TRAP_BARS : BARS)[unit];
  const [bar, setBar] = useState(() => bars[0]!);
  const barValue = bars.includes(bar) ? bar : bars[0]!;
  const breakdown = platesFor(totalKg, unit, fromDisplayMass(barValue, unit));
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Plates" description={exerciseName}>
      <div className="flex flex-col gap-5">
        <div className="flex items-baseline justify-between">
          <span className="label-caps text-text-2">Total</span>
          <span className="font-mono text-30 font-medium tracking-tight text-text">
            {breakdown.total} <span className="text-15 text-text-2">{unit}</span>
          </span>
        </div>
        <BarGraphic breakdown={breakdown} />
        {breakdown.perSide.length === 0 ? (
          <p className="text-15 text-text-2">Just the bar.</p>
        ) : (
          <div>
            <p className="mb-2 label-caps text-text-2">Each side</p>
            <ul className="flex flex-wrap gap-2">
              {breakdown.perSide.map((p) => (
                <li key={p.plate} className="rounded-control border border-border bg-surface-2 px-3 py-2 font-mono text-17 text-text">
                  {p.plate}
                  <span className="text-text-2"> × {p.count}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {breakdown.remainder > 0 ? (
          <p className="text-13 text-warning-ink">
            {breakdown.remainder} {unit} can’t be made with standard plates — this is the closest load.
          </p>
        ) : null}
        <div>
          <p className="mb-2 label-caps text-text-2">Bar</p>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Bar weight">
            {bars.map((b) => (
              <button
                key={b}
                type="button"
                role="radio"
                aria-checked={barValue === b}
                onClick={() => setBar(b)}
                className={cn(
                  "h-12 rounded-control border font-mono text-15 font-medium",
                  barValue === b ? "border-text bg-text text-bg" : "border-border bg-surface text-text active:bg-surface-2",
                )}
              >
                {b} {unit}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Sheet>
  );
}

/** A side-on bar: sleeve with plates sized by weight, heaviest nearest the collar. */
function BarGraphic({ breakdown }: { breakdown: PlateBreakdown }) {
  const max = PLATES[breakdown.unit][0]!;
  const plates = breakdown.perSide.flatMap((p) => Array.from({ length: p.count }, () => p.plate));
  return (
    <div aria-hidden className="flex h-28 items-center rounded-card bg-surface-2 px-4">
      <div className="h-2.5 flex-1 rounded-l-full bg-border-strong/60" />
      <div className="h-6 w-2 shrink-0 rounded-[2px] bg-border-strong" />
      <div className="flex items-center gap-[3px] px-1">
        {plates.map((p, i) => (
          <div
            key={i}
            className="flex w-4 shrink-0 items-end justify-center rounded-[3px] bg-text pb-0.5"
            style={{ height: `${Math.max(28, Math.round((Math.sqrt(p / max) * 96)))}px`, opacity: 0.55 + 0.45 * (p / max) }}
          />
        ))}
      </div>
      <div className="h-3.5 w-12 shrink-0 rounded-r-[3px] bg-border-strong/60" />
    </div>
  );
}
