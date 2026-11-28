"use client";

import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/cn";
import { toneVar, type Tone } from "@/components/ui/tone";
import { useWidth } from "./use-width";

export interface BarDatum {
  /** Axis label under the bar, e.g. "M". */
  label: string;
  /** `null` = no data for this slot (drawn as an empty stub). */
  value: number | null;
}

export interface BarChartProps {
  data: BarDatum[];
  /** Dashed target line, e.g. the daily protein target. */
  target?: number;
  /** Index drawn in full strength (e.g. today); the others are softer. Default: last. */
  highlightIndex?: number | null;
  height?: number;
  tone?: Tone;
  /** Value label above the highlighted bar. */
  formatValue?: (v: number) => string;
  /** Upper bound; defaults to max(data, target) × 1.1. */
  max?: number;
  label: string;
  className?: string;
}

/** Vertical bars (e.g. 7 days) with an optional dashed target line. */
export function BarChart({
  data,
  target,
  highlightIndex,
  height = 160,
  tone = "neutral",
  formatValue = (v) => String(Math.round(v)),
  max: maxProp,
  label,
  className,
}: BarChartProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const reduced = useReducedMotion();
  const hi = highlightIndex === undefined ? data.length - 1 : highlightIndex;
  const top = 22;
  const bottom = 22;
  const innerH = height - top - bottom;
  const values = data.map((d) => d.value ?? 0);
  const max = maxProp ?? Math.max(1, ...values, target ?? 0) * 1.08;
  const n = Math.max(1, data.length);
  const slot = width / n;
  const barW = Math.min(36, slot * 0.56);
  const y = (v: number) => top + innerH - (v / max) * innerH;

  return (
    <div ref={ref} role="img" aria-label={label} className={cn("w-full", className)} style={{ height }}>
      {width > 0 ? (
        <svg width={width} height={height} aria-hidden className="block overflow-visible">
          <line x1={0} x2={width} y1={top + innerH} y2={top + innerH} stroke="var(--border)" />
          {data.map((d, i) => {
            const cx = slot * i + slot / 2;
            const v = d.value ?? 0;
            const h = Math.max(0, (v / max) * innerH);
            const isHi = i === hi;
            const met = target !== undefined && v >= target;
            return (
              <g key={`${d.label}-${i}`}>
                {d.value === null || v === 0 ? (
                  <rect x={cx - barW / 2} y={top + innerH - 3} width={barW} height={3} rx={1.5} fill="var(--border)" />
                ) : (
                  <motion.rect
                    x={cx - barW / 2}
                    width={barW}
                    rx={Math.min(6, barW / 3)}
                    fill={toneVar[tone]}
                    fillOpacity={isHi || met ? 1 : 0.42}
                    initial={reduced ? false : { y: top + innerH, height: 0 }}
                    animate={{ y: top + innerH - h, height: h }}
                    transition={reduced ? { duration: 0 } : { duration: 0.28, ease: [0.22, 1, 0.36, 1], delay: Math.min(i * 0.015, 0.15) }}
                  />
                )}
                {isHi && d.value !== null ? (
                  <text x={cx} y={y(v) - 7} textAnchor="middle" className="fill-text font-mono text-[12px] font-medium">
                    {formatValue(v)}
                  </text>
                ) : null}
                <text
                  x={cx}
                  y={height - 5}
                  textAnchor="middle"
                  className={cn("text-[11px]", isHi ? "fill-text font-semibold" : "fill-text-3")}
                >
                  {d.label}
                </text>
              </g>
            );
          })}
          {target !== undefined ? (
            <line
              x1={0}
              x2={width}
              y1={y(target)}
              y2={y(target)}
              stroke="var(--text-2)"
              strokeWidth={1}
              strokeDasharray="3 4"
            />
          ) : null}
        </svg>
      ) : null}
    </div>
  );
}
