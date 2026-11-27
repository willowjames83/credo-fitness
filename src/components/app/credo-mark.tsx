import { arcPath, layoutArcs } from "@/components/charts/geometry";
import { cn } from "@/lib/cn";

const ARCS = [
  { weight: 35, color: "var(--ember)" },
  { weight: 35, color: "var(--cardio)" },
  { weight: 15, color: "var(--stability)" },
  { weight: 15, color: "var(--nutrition)" },
];

/** The Credo mark: the four-arc ring, fully drawn. Decorative. */
export function CredoMark({ size = 24, className }: { size?: number; className?: string }) {
  const stroke = size * 0.15;
  const r = size / 2 - stroke / 2;
  const c = size / 2;
  const gap = ((size * 0.06 + stroke) / r) * (180 / Math.PI);
  const spans = layoutArcs(
    ARCS.map((a) => a.weight),
    gap,
  );
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className={cn("shrink-0", className)}>
      {ARCS.map((a, i) => (
        <path
          key={i}
          d={arcPath(c, c, r, spans[i]![0], spans[i]![1])}
          fill="none"
          stroke={a.color}
          strokeWidth={stroke}
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}

/** Mark + serif wordmark. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <CredoMark size={22} />
      <span className="font-display display-tight text-30 leading-none text-text">Credo</span>
    </span>
  );
}
