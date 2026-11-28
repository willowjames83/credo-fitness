"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "@/lib/cn";
import { toneInkVar, toneVar, type Tone } from "@/components/ui/tone";
import { niceScale } from "./geometry";
import { useWidth } from "./use-width";

export interface LinePoint {
  /** Usually an epoch-ms timestamp or an index. */
  x: number;
  y: number;
}

export interface LineSeries {
  label: string;
  points: LinePoint[];
}

export interface LineChartProps {
  /** The highlighted series. */
  series: LineSeries;
  /** Optional muted comparison (e.g. previous period, population median). */
  comparison?: LineSeries;
  /**
   * Points drawn apart from the line as small hollow markers (e.g. deload sessions: lighter on
   * purpose, so they are shown but do not bend the trend). They count toward the axes.
   */
  marks?: LinePoint[];
  /** Optional horizontal reference line. */
  target?: { value: number; label?: string };
  height?: number;
  tone?: Tone;
  formatY?: (y: number) => string;
  formatX?: (x: number) => string;
  /** Force the y range (otherwise rounded from the data). */
  yDomain?: [number, number];
  /**
   * Smallest y range drawn (ignored with `yDomain`): a score that moves 61 → 62 should not look
   * like a cliff. The range is centred on the data and never goes below 0 for positive data.
   */
  minSpan?: number;
  /** Accessible summary, e.g. "Credo Score over 12 weeks, from 58 to 71". */
  label: string;
  className?: string;
}

const M = { top: 20, right: 44, bottom: 24, left: 34 };

const defaultFormat = (n: number) => String(Math.round(n * 10) / 10);

/**
 * Trend chart: one highlighted series with a direct end label, an optional muted comparison,
 * three hairline gridlines and touch/pointer/keyboard scrubbing.
 */
export function LineChart({
  series,
  comparison,
  marks,
  target,
  height = 200,
  tone = "neutral",
  formatY = defaultFormat,
  formatX = defaultFormat,
  yDomain,
  minSpan,
  label,
  className,
}: LineChartProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const points = series.points;
  const all = [...points, ...(comparison?.points ?? []), ...(marks ?? [])];

  const innerW = Math.max(0, width - M.left - M.right);
  const innerH = height - M.top - M.bottom;

  const ys = all.map((p) => p.y).concat(target ? [target.value] : []);
  let lo = Math.min(...ys);
  let hi = Math.max(...ys);
  if (minSpan && hi - lo < minSpan) {
    const mid = (lo + hi) / 2;
    lo = mid - minSpan / 2;
    hi = mid + minSpan / 2;
    if (lo < 0 && Math.min(...ys) >= 0) {
      hi -= lo;
      lo = 0;
    }
  }
  const scale = yDomain ? niceScale(yDomain[0], yDomain[1], 3) : niceScale(lo, hi, 3);
  const yMin = yDomain?.[0] ?? scale.min;
  const yMax = yDomain?.[1] ?? scale.max;
  const ticks = scale.ticks.filter((t) => t >= yMin && t <= yMax);
  const xs = all.map((p) => p.x);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);

  const sx = (x: number) => M.left + (xMax === xMin ? innerW / 2 : ((x - xMin) / (xMax - xMin)) * innerW);
  const sy = (y: number) => M.top + (1 - (y - yMin) / (yMax - yMin || 1)) * innerH;
  const path = (pts: LinePoint[]) =>
    pts.map((p, i) => `${i ? "L" : "M"} ${sx(p.x).toFixed(2)} ${sy(p.y).toFixed(2)}`).join(" ");

  function nearest(clientX: number, rect: DOMRect) {
    const x = clientX - rect.left;
    let best = 0;
    let bestD = Infinity;
    points.forEach((p, i) => {
      const d = Math.abs(sx(p.x) - x);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  }

  function onPointer(e: PointerEvent<SVGSVGElement>) {
    if (points.length === 0) return;
    setActive(nearest(e.clientX, e.currentTarget.getBoundingClientRect()));
  }

  function onKey(e: KeyboardEvent) {
    if (points.length === 0) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const dir = e.key === "ArrowRight" ? 1 : -1;
      setActive((i) => Math.min(points.length - 1, Math.max(0, (i ?? points.length - 1) + (i === null ? 0 : dir))));
    }
    if (e.key === "Escape") setActive(null);
  }

  const last = points[points.length - 1];
  const activePoint = active !== null ? points[active] : undefined;
  const empty = points.length === 0;

  return (
    <div
      ref={ref}
      className={cn("relative w-full select-none", className)}
      style={{ height }}
    >
      {width > 0 && !empty ? (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={label}
          tabIndex={0}
          onKeyDown={onKey}
          onBlur={() => setActive(null)}
          onPointerDown={onPointer}
          onPointerMove={onPointer}
          onPointerLeave={() => setActive(null)}
          className="block touch-pan-y overflow-visible rounded-control focus-visible:outline-offset-4"
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={width - M.right + 8} y1={sy(t)} y2={sy(t)} stroke="var(--border)" strokeWidth={1} />
              <text
                x={M.left - 8}
                y={sy(t)}
                dy="0.32em"
                textAnchor="end"
                className="fill-text-3 font-mono text-[11px]"
              >
                {formatY(t)}
              </text>
            </g>
          ))}

          {target ? (
            <g>
              <line
                x1={M.left}
                x2={width - M.right + 8}
                y1={sy(target.value)}
                y2={sy(target.value)}
                stroke="var(--text-3)"
                strokeWidth={1}
                strokeDasharray="3 4"
              />
              {target.label ? (
                <text x={width - M.right + 8} y={sy(target.value) - 6} textAnchor="end" className="fill-text-3 text-[11px]">
                  {target.label}
                </text>
              ) : null}
            </g>
          ) : null}

          {comparison && comparison.points.length > 1 ? (
            <path d={path(comparison.points)} fill="none" stroke="var(--text-3)" strokeOpacity={0.55} strokeWidth={1.5} strokeLinejoin="round" />
          ) : null}

          {marks?.map((m, i) => (
            <circle
              key={`m-${i}`}
              cx={sx(m.x)}
              cy={sy(m.y)}
              r={3}
              fill="var(--surface)"
              stroke="var(--text-3)"
              strokeWidth={1.5}
            />
          ))}

          <path d={path(points)} fill="none" stroke={toneVar[tone]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

          {last ? (
            <g>
              <circle cx={sx(last.x)} cy={sy(last.y)} r={3.5} fill={toneVar[tone]} stroke="var(--surface)" strokeWidth={2} />
              <text x={sx(last.x) + 8} y={sy(last.y)} dy="0.32em" fill={toneInkVar[tone]} className="font-mono text-[13px] font-medium">
                {formatY(last.y)}
              </text>
            </g>
          ) : null}

          <text x={M.left} y={height - 6} className="fill-text-3 text-[11px]">
            {formatX(xMin)}
          </text>
          <text x={width - M.right} y={height - 6} textAnchor="end" className="fill-text-3 text-[11px]">
            {formatX(xMax)}
          </text>

          {activePoint ? (
            <g pointerEvents="none">
              <line x1={sx(activePoint.x)} x2={sx(activePoint.x)} y1={M.top} y2={M.top + innerH} stroke="var(--text-2)" strokeWidth={1} />
              <circle cx={sx(activePoint.x)} cy={sy(activePoint.y)} r={4.5} fill={toneVar[tone]} stroke="var(--surface)" strokeWidth={2} />
            </g>
          ) : null}
        </svg>
      ) : null}

      {activePoint ? (
        <div
          aria-live="polite"
          className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 -translate-y-[calc(100%+4px)] rounded-control border border-border bg-surface px-2.5 py-1.5 whitespace-nowrap shadow-float"
          style={{ left: Math.min(Math.max(sx(activePoint.x), 48), width - 48) }}
        >
          <span className="block font-mono text-15 font-medium text-text">{formatY(activePoint.y)}</span>
          <span className="block text-11 text-text-2">{formatX(activePoint.x)}</span>
        </div>
      ) : null}

      {empty ? (
        <div role="img" aria-label={label} className="flex h-full items-center justify-center rounded-card border border-dashed border-border text-13 text-text-3">
          No data yet
        </div>
      ) : null}
    </div>
  );
}
