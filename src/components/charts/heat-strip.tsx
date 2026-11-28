import { cn } from "@/lib/cn";
import { toneVar, type Tone } from "@/components/ui/tone";

export interface HeatCell {
  /** Stable key, e.g. a DayKey. */
  key: string;
  /** Intensity 0–1; 0 = nothing logged, null = outside the range (drawn blank). */
  value: number | null;
  /** Per-day text for pointer users, e.g. "Mon 24 Nov: 48 min". Hover-only: keep the same facts reachable by tap elsewhere (Progress links the grid to History). */
  label?: string;
  /** Outline this cell (today). */
  current?: boolean;
}

export interface HeatStripProps {
  cells: HeatCell[];
  /**
   * `strip`: one row of equal cells that fills the width (a week, a month).
   * `grid`: GitHub-style columns of 7 (cells are column-major: week 1 Mon…Sun, week 2 …).
   */
  variant?: "strip" | "grid";
  tone?: Tone;
  /** Cell size in px for `grid`. Default 14. */
  cellSize?: number;
  /** Labels under a strip's cells (e.g. M T W T F S S). */
  axisLabels?: string[];
  label: string;
  className?: string;
}

function fillFor(value: number | null, tone: Tone): string {
  if (value === null) return "transparent";
  if (value <= 0) return "var(--surface-2)";
  const level = value < 0.34 ? 30 : value < 0.67 ? 58 : value < 1 ? 80 : 100;
  return `color-mix(in srgb, ${toneVar[tone]} ${level}%, var(--surface-2))`;
}

/** Calendar intensity cells: a strip of days, or a grid of weeks. */
export function HeatStrip({ cells, variant = "strip", tone = "neutral", cellSize = 14, axisLabels, label, className }: HeatStripProps) {
  const active = cells.filter((c) => c.value !== null && c.value > 0).length;
  return (
    <div role="img" aria-label={`${label}: ${active} of ${cells.filter((c) => c.value !== null).length} days active`} className={cn("w-full", className)}>
      {variant === "strip" ? (
        <>
          <div aria-hidden className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))` }}>
            {cells.map((c) => (
              <span
                key={c.key}
                title={c.label}
                className={cn("aspect-square max-h-11 w-full rounded-[7px]", c.current && "ring-2 ring-text ring-offset-2 ring-offset-surface")}
                style={{ backgroundColor: fillFor(c.value, tone) }}
              />
            ))}
          </div>
          {axisLabels ? (
            <div aria-hidden className="mt-1.5 grid gap-1.5 text-center text-[11px] text-text-3" style={{ gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))` }}>
              {axisLabels.map((l, i) => (
                <span key={i} className={cn(cells[i]?.current && "font-semibold text-text")}>
                  {l}
                </span>
              ))}
            </div>
          ) : null}
        </>
      ) : (
        <div
          aria-hidden
          className="grid w-max grid-flow-col grid-rows-7"
          style={{ gap: Math.max(2, Math.round(cellSize / 5)), gridAutoColumns: cellSize }}
        >
          {cells.map((c) => (
            <span
              key={c.key}
              title={c.label}
              className={cn("rounded-[3px]", c.current && "ring-1 ring-text")}
              style={{ width: cellSize, height: cellSize, backgroundColor: fillFor(c.value, tone) }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
