import { cn } from "@/lib/cn";

const ZONE_FILL = ["bg-zone-1", "bg-zone-2", "bg-zone-3", "bg-zone-4", "bg-zone-5"] as const;

export interface ZoneBarProps {
  /** Seconds in heart-rate zones 1–5. */
  seconds: readonly [number, number, number, number, number];
  /** Zone to emphasise in the legend (1–5). Default 2. */
  highlightZone?: 1 | 2 | 3 | 4 | 5;
  /** Show the per-zone minutes under the bar. Default true. */
  showLegend?: boolean;
  label?: string;
  className?: string;
}

function minutes(s: number): string {
  const m = Math.round(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}

/** Time in each of the 5 heart-rate zones as one stacked bar, with direct labels. */
export function ZoneBar({ seconds, highlightZone = 2, showLegend = true, label = "Time in heart-rate zones", className }: ZoneBarProps) {
  const total = seconds.reduce((a, b) => a + b, 0);
  const summary = seconds.map((s, i) => `zone ${i + 1} ${minutes(s)}`).join(", ");
  return (
    <div role="img" aria-label={`${label}: ${total ? summary : "no data"}`} className={cn("w-full", className)}>
      <div aria-hidden className="flex h-3 gap-[3px] overflow-hidden rounded-full">
        {total === 0 ? (
          <span className="h-full flex-1 rounded-full bg-surface-2" />
        ) : (
          seconds.map((s, i) =>
            s > 0 ? (
              <span
                key={i}
                className={cn("h-full first:rounded-l-full last:rounded-r-full", ZONE_FILL[i])}
                style={{ flexGrow: s, flexBasis: 0, minWidth: 3 }}
              />
            ) : null,
          )
        )}
      </div>
      {showLegend ? (
        <div aria-hidden className="mt-3 grid grid-cols-5 gap-1">
          {seconds.map((s, i) => {
            const hi = i + 1 === highlightZone;
            return (
              <div key={i} className="flex flex-col gap-0.5">
                <span className="flex items-center gap-1.5 text-11 text-text-2">
                  <span className={cn("size-2 rounded-full", ZONE_FILL[i])} />Z{i + 1}
                </span>
                <span className={cn("font-mono text-13", hi ? "font-semibold text-text" : "text-text-2")}>
                  {minutes(s)}
                </span>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
