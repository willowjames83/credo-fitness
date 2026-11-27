import { cn } from "@/lib/cn";
import { toneFill, toneSoft, type Tone } from "@/components/ui/tone";
import { clamp01 } from "./geometry";

export interface PercentileBarProps {
  /** Percentile 0–100, or null when unknown (no marker). */
  value: number | null;
  tone?: Tone;
  /** Accessible name, e.g. "Grip strength percentile for women 40–49". */
  label: string;
  /** Show 0 / 25 / 50 / 75 / 100 under the track. Default true. */
  showScale?: boolean;
  className?: string;
}

function ordinal(n: number): string {
  const r = Math.round(n);
  const s = r % 100 >= 11 && r % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[r % 10] ?? "th";
  return `${r}${s}`;
}

/** Where a result sits among peers: a 0–100 track with quartile ticks and a marker. */
export function PercentileBar({ value, tone = "neutral", label, showScale = true, className }: PercentileBarProps) {
  const pct = value === null ? null : clamp01(value / 100) * 100;
  return (
    <div
      role="img"
      aria-label={pct === null ? `${label}: not enough data` : `${label}: ${ordinal(pct)} percentile`}
      className={cn("w-full", className)}
    >
      <div className="relative h-7">
        {pct !== null ? (
          <span
            aria-hidden
            className={cn("absolute top-0 -translate-x-1/2 rounded-full px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium whitespace-nowrap", toneSoft[tone])}
            style={{ left: `clamp(16px, ${pct}%, calc(100% - 16px))` }}
          >
            {ordinal(pct)}
          </span>
        ) : null}
      </div>
      <div aria-hidden className="relative h-2 rounded-full bg-surface-2">
        {pct !== null ? (
          <div className={cn("absolute inset-y-0 left-0 rounded-full opacity-30", toneFill[tone])} style={{ width: `${pct}%` }} />
        ) : null}
        {[25, 50, 75].map((q) => (
          <span key={q} className="absolute top-1/2 h-3.5 w-px -translate-y-1/2 bg-border-strong/50" style={{ left: `${q}%` }} />
        ))}
        {pct !== null ? (
          <span
            className={cn("absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface", toneFill[tone])}
            style={{ left: `${pct}%` }}
          />
        ) : null}
      </div>
      {showScale ? (
        <div aria-hidden className="relative mt-1.5 h-4 font-mono text-[11px] text-text-3">
          {[0, 25, 50, 75, 100].map((q) => (
            <span
              key={q}
              className={cn("absolute", q === 0 ? "left-0" : q === 100 ? "right-0" : "-translate-x-1/2")}
              style={q > 0 && q < 100 ? { left: `${q}%` } : undefined}
            >
              {q}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
