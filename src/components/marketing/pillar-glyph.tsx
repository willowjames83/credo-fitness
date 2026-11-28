import type { Pillar } from "@/domain/types";
import { arcPath, layoutArcs } from "@/components/charts/geometry";
import { PILLAR_ORDER, PILLAR_STROKE, PILLAR_WEIGHTS } from "./example";

/**
 * The Credo mark with one pillar's arc drawn in colour and the others as a quiet track:
 * "this is the part of the ring we are talking about". Decorative.
 */
export function PillarGlyph({ pillar, size = 36 }: { pillar: Pillar; size?: number }) {
  const stroke = size * 0.13;
  const r = size / 2 - stroke / 2;
  const c = size / 2;
  const gap = ((size * 0.06 + stroke) / r) * (180 / Math.PI);
  const spans = layoutArcs(
    PILLAR_ORDER.map((p) => PILLAR_WEIGHTS[p]),
    gap,
  );
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden
      className="shrink-0"
    >
      {PILLAR_ORDER.map((p, i) => (
        <path
          key={p}
          d={arcPath(c, c, r, spans[i]![0], spans[i]![1])}
          fill="none"
          stroke={p === pillar ? PILLAR_STROKE[p] : "var(--border)"}
          strokeWidth={stroke}
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}
