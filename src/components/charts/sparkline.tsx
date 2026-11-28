"use client";

import { cn } from "@/lib/cn";
import { toneVar, type Tone } from "@/components/ui/tone";
import { useWidth } from "./use-width";

export interface SparklineProps {
  /** Values in order; `null` breaks the line (a gap in the data). */
  data: Array<number | null>;
  /** Height in px. Default 32. Width fills the container. */
  height?: number;
  tone?: Tone;
  /** Soft fill under the line. Default true. */
  area?: boolean;
  /** Dot on the last point. Default true. */
  showLast?: boolean;
  /** Accessible description, e.g. "Bodyweight, last 30 days: 81.2 to 79.8 kg". */
  label: string;
  className?: string;
}

/** Tiny trend line for cards and rows. */
export function Sparkline({ data, height = 32, tone = "neutral", area = true, showLast = true, label, className }: SparklineProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const values = data.filter((v): v is number => v !== null);
  const pad = 3;

  let line = "";
  let fill = "";
  let last: [number, number] | null = null;
  if (width > 0 && values.length > 0) {
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const step = data.length > 1 ? (width - pad * 2) / (data.length - 1) : 0;
    const x = (i: number) => pad + i * step;
    const y = (v: number) => pad + (1 - (v - min) / span) * (height - pad * 2);
    let segStart: number | null = null;
    data.forEach((v, i) => {
      if (v === null) {
        if (segStart !== null) fill += `L ${x(i - 1)} ${height} L ${x(segStart)} ${height} Z `;
        segStart = null;
        return;
      }
      const cmd = segStart === null ? "M" : "L";
      line += `${cmd} ${x(i).toFixed(2)} ${y(v).toFixed(2)} `;
      fill += `${cmd} ${x(i).toFixed(2)} ${y(v).toFixed(2)} `;
      if (segStart === null) segStart = i;
      last = [x(i), y(v)];
    });
    if (segStart !== null) fill += `L ${x(data.length - 1)} ${height} L ${x(segStart)} ${height} Z`;
  }
  const lastPoint = last as [number, number] | null;

  return (
    <div ref={ref} role="img" aria-label={label} className={cn("w-full", className)} style={{ height }}>
      {width > 0 ? (
        <svg width={width} height={height} aria-hidden className="block overflow-visible">
          {area ? <path d={fill} fill={toneVar[tone]} fillOpacity={0.08} /> : null}
          <path d={line} fill="none" stroke={toneVar[tone]} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
          {showLast && lastPoint ? (
            <circle cx={lastPoint[0]} cy={lastPoint[1]} r={2.75} fill={toneVar[tone]} stroke="var(--surface)" strokeWidth={1.5} />
          ) : null}
        </svg>
      ) : null}
    </div>
  );
}
