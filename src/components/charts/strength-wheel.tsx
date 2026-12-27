"use client";

import { useId, useLayoutEffect, useState } from "react";
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type MotionValue,
} from "motion/react";
import { cn } from "@/lib/cn";
import { arcPath, clamp01, polar, wedgePath, wedgePoints } from "./geometry";

export interface WheelSegment<K extends string = string> {
  key: K;
  /** On the rim, in caps. Keep it to about ten letters. */
  label: string;
  /** Relative weight; the wedge's angle is proportional to it. */
  weight: number;
  /** 0–100 (how far the wedge fills), or null with no result (empty outline). */
  value: number | null;
  /** What a screen reader hears for the wedge, e.g. "Grip, 80th percentile". */
  description: string;
}

export interface StrengthWheelProps<K extends string = string> {
  /** The number in the middle, or null ("—"). */
  score: number | null;
  /** Clockwise from the top. */
  segments: ReadonlyArray<WheelSegment<K>>;
  /** 0–100 around the number (consistency), or null when it is not part of the score. */
  ring: number | null;
  /** The dashed line across every wedge: the typical value. Default 50. */
  typical?: number;
  selected?: K | null;
  /** A wedge was tapped; null when the selected one was tapped again. */
  onSelect: (key: K | null) => void;
  /** Names the group of wedges, e.g. "Strength score 66: eight movements". */
  label: string;
  className?: string;
}

// The drawing's own units; it scales to its container.
const SIZE = 320;
const C = SIZE / 2;
const RING_R = 42;
const HUB_R = 52;
const RIM_R = 137;
const LABEL_R = 146;
const GAP = 5;
const CORNER = 7;

const radiusAt = (value: number) => HUB_R + (RIM_R - HUB_R) * clamp01(value / 100);

/**
 * What a strength score is made of, in one look: one wedge per movement (its angle is its weight,
 * its length its percentile), a dashed line where a typical result reaches, and consistency as the
 * ring around the number. Every wedge is a button.
 */
export function StrengthWheel<K extends string>({
  score,
  segments,
  ring,
  typical = 50,
  selected = null,
  onSelect,
  label,
  className,
}: StrengthWheelProps<K>) {
  const id = useId();
  const reduced = useReducedMotion();
  const [focused, setFocused] = useState<K | null>(null);
  const grow = useMotionValue(0);
  // Layout effect: with reduced motion the wheel is full before the first paint.
  useLayoutEffect(() => {
    if (reduced) {
      grow.set(1);
      return;
    }
    const controls = animate(grow, 1, { duration: 0.9, ease: [0.22, 1, 0.36, 1] });
    return () => controls.stop();
  }, [grow, reduced]);

  const total = segments.reduce((a, s) => a + s.weight, 0) || 1;
  const starts = segments.map(
    (_, i) => (segments.slice(0, i).reduce((a, s) => a + s.weight, 0) / total) * 360,
  );
  const wedges = segments.map((segment, i) => {
    const start = starts[i]!;
    return { segment, start, end: start + (segment.weight / total) * 360 };
  });

  return (
    <div
      role="group"
      aria-label={label}
      className={cn("relative mx-auto aspect-square w-full max-w-[340px]", className)}
    >
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        aria-hidden
        className="absolute inset-0 size-full overflow-visible"
      >
        {wedges.map(({ segment, start, end }, i) => {
          const dimmed = selected != null && selected !== segment.key;
          const mid = (start + end) / 2;
          // Labels under the wheel run the other way round, so none is upside down.
          const flip = mid > 90 && mid < 270;
          const measured = segment.value != null;
          const past = measured && segment.value! >= typical;
          const baseline = flip ? LABEL_R + 9 : LABEL_R;
          const [x1, y1] = polar(C, C, baseline, start);
          const [x2, y2] = polar(C, C, baseline, end);
          return (
            <g key={segment.key}>
              <g
                className={cn(
                  "transition-opacity duration-150 motion-reduce:transition-none",
                  dimmed && "opacity-35",
                )}
              >
                <path
                  d={wedgePath(C, C, HUB_R, RIM_R, start, end, { gap: GAP, corner: CORNER })}
                  fill={measured ? "var(--ember-track)" : "none"}
                  stroke={measured ? "none" : "var(--border-strong)"}
                />
                {measured ? (
                  <Fill
                    grow={grow}
                    delay={i * 0.05}
                    value={segment.value!}
                    start={start}
                    end={end}
                  />
                ) : null}
                {measured ? (
                  <path
                    d={arcPath(C, C, radiusAt(typical), start + 3.5, end - 3.5)}
                    fill="none"
                    stroke={past ? "var(--on-ember)" : "var(--text-2)"}
                    strokeWidth={1.5}
                    strokeDasharray="3 4"
                  />
                ) : null}
              </g>
              {focused === segment.key ? (
                <path
                  d={wedgePath(C, C, HUB_R - 1, RIM_R + 1, start, end, {
                    gap: GAP - 2,
                    corner: CORNER + 1,
                  })}
                  fill="none"
                  stroke="var(--text)"
                  strokeWidth={2}
                />
              ) : null}
              <path
                id={`${id}-${segment.key}`}
                fill="none"
                d={
                  flip
                    ? `M ${x2} ${y2} A ${baseline} ${baseline} 0 0 0 ${x1} ${y1}`
                    : `M ${x1} ${y1} A ${baseline} ${baseline} 0 0 1 ${x2} ${y2}`
                }
              />
              <text
                fontSize={12}
                fontWeight={600}
                letterSpacing="0.05em"
                textAnchor="middle"
                className={cn(
                  "transition-[fill] duration-150 motion-reduce:transition-none",
                  selected === segment.key ? "fill-text" : "fill-text-2",
                )}
              >
                <textPath href={`#${id}-${segment.key}`} startOffset="50%">
                  {segment.label.toUpperCase()}
                </textPath>
              </text>
            </g>
          );
        })}
        {ring != null ? <Ring grow={grow} value={ring} /> : null}
        <text
          x={C}
          y={C}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={56}
          letterSpacing="-0.02em"
          className={cn("font-display", score == null ? "fill-text-3" : "fill-text")}
        >
          {score ?? "—"}
        </text>
      </svg>

      {/* Real buttons over the drawing, each cut to its wedge (and its label on the rim). */}
      {wedges.map(({ segment, start, end }) => (
        <button
          key={segment.key}
          type="button"
          aria-pressed={selected === segment.key}
          aria-label={segment.description}
          onClick={() => onSelect(selected === segment.key ? null : segment.key)}
          onFocus={(e) =>
            setFocused(e.currentTarget.matches(":focus-visible") ? segment.key : null)
          }
          onBlur={() => setFocused(null)}
          className="absolute touch-manipulation outline-none"
          style={hitArea(start, end)}
        />
      ))}
    </div>
  );
}

/** One wedge's fill, growing out from the hub to its value. */
function Fill({
  grow,
  delay,
  value,
  start,
  end,
}: {
  grow: MotionValue<number>;
  delay: number;
  value: number;
  start: number;
  end: number;
}) {
  const d = useTransform(grow, (t) => {
    // Each wedge starts a little after the one before; all are full at t = 1.
    const own = clamp01((t - delay) / (1 - delay));
    return wedgePath(C, C, HUB_R, radiusAt(value * own), start, end, { gap: GAP, corner: CORNER });
  });
  return <motion.path d={d} fill="var(--ember)" />;
}

/** Consistency, around the number, in ink: it is not a movement, so it is not ember. */
function Ring({ grow, value }: { grow: MotionValue<number>; value: number }) {
  const d = useTransform(grow, (t) => arcPath(C, C, RING_R, 0, 360 * clamp01(value / 100) * t));
  return (
    <>
      <circle cx={C} cy={C} r={RING_R} fill="none" stroke="var(--border)" strokeWidth={4} />
      {value > 0 ? (
        <motion.path
          d={d}
          fill="none"
          stroke="var(--text)"
          strokeWidth={4}
          strokeLinecap={value < 100 ? "round" : "butt"}
        />
      ) : null}
    </>
  );
}

/** A button's box and cut-out, in percentages, so they scale with the drawing. */
function hitArea(start: number, end: number): React.CSSProperties {
  const pts = wedgePoints(C, C, HUB_R - 4, LABEL_R + 14, start, end);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  const [w, h] = [Math.max(...xs) - x, Math.max(...ys) - y];
  const pct = (n: number, of: number) => `${((n / of) * 100).toFixed(2)}%`;
  return {
    left: pct(x, SIZE),
    top: pct(y, SIZE),
    width: pct(w, SIZE),
    height: pct(h, SIZE),
    clipPath: `polygon(${pts.map(([px, py]) => `${pct(px - x, w)} ${pct(py - y, h)}`).join(", ")})`,
  };
}
